// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for the RustyMail server, for the snooze spike only. It answers the
// dashboard's own requests from fictional mail held in memory, and adds the snooze
// routes a real server would have. Two copies run side by side, one behind the
// "today" dashboard and one behind the dashboard with snooze, so that what is done
// in one never shows in the other. A third port serves the comparison page.
//
// Ports come from the environment (see spike.env); nothing here is a default.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { World } from './world.mjs';

const LOOPBACK = '127.0.0.1';
const HEARTBEAT_MS = 20_000;
const API = '/api/dashboard';
// The only files the comparison port hands out.
const PAGES = {
  'compare.html': 'text/html; charset=utf-8',
  'mockup.html': 'text/html; charset=utf-8',
  'mockup.css': 'text/css; charset=utf-8',
  'mockup.js': 'text/javascript; charset=utf-8',
  'mockup-times.js': 'text/javascript; charset=utf-8',
};

function port(name) {
  const value = Number(process.env[name]);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be set to a port number (see spike.env)`);
  return value;
}

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  let text = '';
  for await (const chunk of request) text += chunk;
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

function page(list, url) {
  const limit = Number(url.searchParams.get('limit') ?? list.length);
  const offset = Number(url.searchParams.get('offset') ?? 0);
  return list.slice(offset, offset + limit);
}

function events(response) {
  response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  response.write(`event: welcome\ndata: ${JSON.stringify({ clientId: 'spike', reconnect: false })}\n\n`);
  const beat = setInterval(() => response.write(': still here\n\n'), HEARTBEAT_MS);
  response.on('close', () => clearInterval(beat));
}

// Answers for the screens the spike does not exercise, so that they open empty instead of failing.
const QUIET = [
  [/\/follow-ups$/, []],
  [/\/process\/queue$/, { one_at_a_time: [], batches: [] }],
  [/\/sync\/status$/, { folder: 'INBOX', status: 'idle', last_uid_synced: null, last_full_sync: null, last_incremental_sync: new Date().toISOString(), error_message: null, emails_synced: 0, emails_total: 0 }],
  [/\/attachments\/list$/, { attachments: [], message_id: '' }],
  [/\/mcp\/tools$/, { tools: [] }],
  [/\/connections$/, []],
  [/\/clients$/, { clients: [], pagination: { total: 0, page: 1, limit: 20, totalPages: 0 } }],
];

function tool(world, body) {
  if (body.tool !== 'get_email_by_uid') return { status: 200, body: { success: false, error: 'Not part of the spike.' } };
  const { uid, folder, account_id } = body.parameters ?? {};
  return { status: 200, body: { success: true, data: world.find(account_id, folder, Number(uid)) } };
}

function decide(world, body) {
  if (body.outcome !== 'trash') return { status: 400, body: { error: 'Only deleting is part of the spike.' } };
  const ids = (body.uids ?? []).map((uid) => world.trash(body.account_id, body.folder, uid)).filter((id) => id !== null);
  if (ids.length === 0) return { status: 404, body: { error: 'This mail is no longer in the folder.' } };
  return { status: 200, body: { decision_ids: ids, batch_id: null, to_folder: 'Trash', follow_up_id: null } };
}

async function snoozeRoutes(world, request, path, url) {
  const one = /^\/snoozes\/(\d+)(\/wake|\/seen)?$/.exec(path);
  if (path === '/snoozes' && request.method === 'GET') {
    const account = url.searchParams.get('account_id');
    const emails = world.snoozed(account);
    return { status: 200, body: { snoozes: world.snoozeRows(account), emails, folder: 'Snoozed', count: emails.length } };
  }
  if (path === '/snoozes' && request.method === 'POST') return world.snooze(await readJson(request));
  if (!one) return null;
  const id = Number(one[1]);
  if (one[2] === '/wake') return world.wake(id);
  if (one[2] === '/seen') return world.seen(id);
  if (request.method === 'PATCH') return world.change(id, await readJson(request));
  if (request.method === 'DELETE') return world.cancel(id);
  return null;
}

async function answer(world, request, response) {
  const url = new URL(request.url, `http://${LOOPBACK}`);
  if (!url.pathname.startsWith(API)) return send(response, 404, { error: 'Not part of the spike.' });
  const path = url.pathname.slice(API.length);
  const account = url.searchParams.get('account_id');

  if (path === '/events') return events(response);
  if (path === '/session') return send(response, 200, {});
  if (path === '/accounts') return send(response, 200, { accounts: world.accounts() });
  if (path === '/cached-folders') return send(response, 200, world.folders(account));
  if (path === '/emails' && request.method === 'GET') {
    const list = world.inFolder(account, url.searchParams.get('folder'));
    return send(response, 200, { emails: page(list, url), folder: url.searchParams.get('folder'), count: list.length });
  }
  if (path === '/inbox/focus') return send(response, 200, world.focus((await readJson(request)).account_id));
  if (path === '/mcp/execute') {
    const result = tool(world, await readJson(request));
    return send(response, result.status, result.body);
  }
  if (path === '/process/decide') {
    const result = decide(world, await readJson(request));
    return send(response, result.status, result.body);
  }
  if (path === '/process/undo') {
    const undone = world.undo((await readJson(request)).decision_id);
    return send(response, undone ? 200 : 404, undone ? { undone: 1, failed: [] } : { error: 'Nothing to undo.' });
  }
  if (path === '/emails/move') {
    const body = await readJson(request);
    const id = world.move(body.account_id, body.from_folder, body.uid, body.to_folder);
    return send(response, id === null ? 404 : 200, id === null ? { error: 'This mail is no longer in the folder.' } : { success: true, decision_id: id });
  }
  const snooze = await snoozeRoutes(world, request, path, url);
  if (snooze) return send(response, snooze.status, snooze.body);
  const quiet = QUIET.find(([pattern]) => pattern.test(path));
  if (quiet) return send(response, 200, quiet[1]);
  console.log(`[fixture] not handled: ${request.method} ${path}`);
  return send(response, 200, {});
}

function serveWorld(world, portNumber, label) {
  http.createServer((request, response) => {
    answer(world, request, response).catch((error) => send(response, 500, { error: String(error) }));
  }).listen(portNumber, LOOPBACK, () => console.log(`[fixture] ${label} mailbox on http://${LOOPBACK}:${portNumber}`));
}

// The comparison page, and the things it can make happen in the mailbox with snooze.
function serveComparison(worlds, portNumber, uiPorts) {
  http.createServer(async (request, response) => {
    const url = new URL(request.url, `http://${LOOPBACK}`);
    if (request.method === 'POST' && url.pathname === '/spike/reset') {
      worlds.before.reset();
      worlds.after.reset();
      return send(response, 200, {});
    }
    if (request.method === 'POST' && url.pathname === '/spike/wake-next') {
      const result = worlds.after.wakeNext({ missed: url.searchParams.get('missed') === '1' });
      return send(response, result.status, result.body);
    }
    if (request.method === 'POST' && url.pathname === '/spike/reply') {
      const result = worlds.after.replyArrives();
      return send(response, result.status, result.body);
    }
    if (url.pathname === '/spike/ports') return send(response, 200, uiPorts);
    const file = url.pathname === '/' ? 'compare.html' : url.pathname.slice(1);
    if (PAGES[file]) {
      response.writeHead(200, { 'Content-Type': PAGES[file], 'Cache-Control': 'no-store' });
      return response.end(await readFile(fileURLToPath(new URL(`./${file}`, import.meta.url))));
    }
    return send(response, 404, { error: 'Not found' });
  }).listen(portNumber, LOOPBACK, () => console.log(`[fixture] comparison page on http://${LOOPBACK}:${portNumber}`));
}

const worlds = { before: new World(), after: new World() };
serveWorld(worlds.before, port('SNOOZE_SPIKE_BEFORE_API_PORT'), 'today');
serveWorld(worlds.after, port('SNOOZE_SPIKE_AFTER_API_PORT'), 'with snooze');
serveComparison(worlds, port('SNOOZE_SPIKE_COMPARE_PORT'), {
  before: port('SNOOZE_SPIKE_BEFORE_UI_PORT'),
  after: port('SNOOZE_SPIKE_AFTER_UI_PORT'),
});
