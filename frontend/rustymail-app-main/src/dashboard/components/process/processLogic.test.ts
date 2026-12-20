// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Run with: node --test src/dashboard/components/process/processLogic.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  actionForKey,
  archiveKey,
  removalChoice,
  replyAllRecipients,
  canCreateFolder,
  decisionSummary,
  dueLabel,
  keyForAction,
  matchingFolders,
  mirrorNote,
  queueOrder,
  processWidth,
} from './processLogic.ts';
import type { QueueItem } from './processTypes.ts';

const item = (uid: number) => ({ uid }) as QueueItem;
const uids = (items: QueueItem[]) => items.map((queued) => queued.uid);

test('Process shortcuts and aliases work in either case', () => {
  assert.equal(actionForKey('Enter'), 'accept');
  assert.equal(actionForKey('r'), 'replyAll');
  assert.equal(actionForKey('R'), 'replyAll');
  assert.equal(actionForKey('d'), 'delegate');
  assert.equal(actionForKey('t'), 'defer');
  assert.equal(actionForKey('f'), 'forward');
  assert.equal(actionForKey('F'), 'forward');
  assert.equal(actionForKey('g'), null);
  assert.equal(actionForKey('m'), 'file');
  assert.equal(actionForKey('Backspace'), 'trash');
  assert.equal(actionForKey('Delete'), 'trash');
  assert.equal(actionForKey('ArrowRight'), 'skip');
  assert.equal(actionForKey('#'), 'trash');
  assert.equal(actionForKey('s'), 'skip');
  assert.equal(actionForKey('z'), 'undo');
  assert.equal(actionForKey('z', { metaKey: true }), 'undo');
  assert.equal(actionForKey('Z', { metaKey: true, shiftKey: true }), null);
  assert.equal(actionForKey('e'), 'archive');
  assert.equal(actionForKey('e', { metaKey: true }), null);
  assert.equal(actionForKey('q'), null);
});

test('Spark Move and Reply work without stealing Find, Minimize or modified Delete', () => {
  assert.equal(actionForKey('M', { metaKey: true, shiftKey: true }), 'file');
  assert.equal(actionForKey('R', { shiftKey: true }), 'respond');
  assert.equal(actionForKey('r', { shiftKey: true }), 'respond');
  assert.equal(actionForKey('r', { metaKey: true }), null);
  assert.equal(actionForKey('r', { ctrlKey: true, shiftKey: true }), null);
  assert.equal(actionForKey('m', { metaKey: true }), null);
  assert.equal(actionForKey('f', { metaKey: true }), null);
  assert.equal(actionForKey('f', { ctrlKey: true }), null);
  assert.equal(actionForKey('f', { altKey: true }), null);
  assert.equal(actionForKey('Delete', { metaKey: true, shiftKey: true }), null);
  assert.equal(actionForKey('Backspace', { shiftKey: true }), null);
  assert.equal(actionForKey('ArrowRight', { shiftKey: true }), null);
  assert.equal(actionForKey('#', { shiftKey: true }), 'trash');
});

test('a button shows the key of its action', () => {
  assert.equal(keyForAction('accept'), 'Enter');
  assert.equal(keyForAction('respond'), '⇧R');
  assert.equal(keyForAction('replyAll'), 'R');
  assert.equal(keyForAction('forward'), 'F');
  assert.equal(keyForAction('file'), 'M');
  assert.equal(keyForAction('trash'), '⌫');
  assert.equal(keyForAction('skip'), '→');
});

test('skipped mails go to the end in the order they were skipped', () => {
  const queue = [item(1), item(2), item(3), item(4)];
  assert.deepEqual(uids(queueOrder(queue, [])), [1, 2, 3, 4]);
  assert.deepEqual(uids(queueOrder(queue, [3, 1])), [2, 4, 3, 1]);
  assert.deepEqual(uids(queueOrder(queue, [9, 2])), [1, 3, 4, 2], 'a skipped mail that left the queue is ignored');
});

const FOLDERS = ['INBOX', 'Jobs/2417 Hollis Kitchen', 'Jobs/2417 Hollis Kitchen/Client', 'Jobs/2422 Brazos Warehouse', 'Legal'];

test('a folder is found by any words of its name, the shortest match first', () => {
  assert.deepEqual(matchingFolders(FOLDERS, 'hollis', 5), ['Jobs/2417 Hollis Kitchen', 'Jobs/2417 Hollis Kitchen/Client']);
  assert.deepEqual(matchingFolders(FOLDERS, 'client HOLLIS', 5), ['Jobs/2417 Hollis Kitchen/Client']);
  assert.deepEqual(matchingFolders(FOLDERS, 'jobs', 2), ['Jobs/2417 Hollis Kitchen', 'Jobs/2422 Brazos Warehouse']);
  assert.deepEqual(matchingFolders(FOLDERS, 'plumbing', 5), []);
  assert.deepEqual(matchingFolders(FOLDERS, '   ', 5), []);
});

test('only a name that is no folder yet can be created', () => {
  assert.equal(canCreateFolder(FOLDERS, 'Jobs/2430 Elm St'), true);
  assert.equal(canCreateFolder(FOLDERS, 'legal'), false);
  assert.equal(canCreateFolder(FOLDERS, '  '), false);
});

test('the undo bar says what was done to which mail', () => {
  assert.equal(decisionSummary('file', 'Tile choice', 'Jobs/Hollis', 1), 'Filed “Tile choice” in Jobs/Hollis');
  assert.equal(decisionSummary('file', '', 'Accounting/Receipts', 4), 'Filed 4 mails in Accounting/Receipts');
  assert.equal(decisionSummary('defer', 'Dock levelers', 'Jobs/Brazos', 1), 'Deferred “Dock levelers”, filed in Jobs/Brazos');
  assert.equal(decisionSummary('respond', 'Tile choice', null, 1), 'Answered “Tile choice”');
  assert.equal(decisionSummary('trash', 'Sale', 'Trash', 3), 'Trashed 3 mails');
});

test('a list says how it stands with Todo Tooling', () => {
  assert.equal(mirrorNote(undefined), null);
  assert.deepEqual(mirrorNote({ connected: false }), {
    text: 'Kept here only. Connect Todo Tooling',
    isProblem: false,
    leadsToConnect: true,
  });
  assert.deepEqual(mirrorNote({ connected: true, created: 2, changed: 0, failed: [] }), {
    text: 'In step with Todo Tooling',
    isProblem: false,
    leadsToConnect: false,
  });
  assert.deepEqual(mirrorNote({ connected: true, failed: ['Tile: refused'] }), {
    text: '1 entry is not in step with Todo Tooling',
    detail: 'Tile: refused',
    isProblem: true,
    leadsToConnect: true,
  });
  assert.equal(mirrorNote({ connected: true, failed: ['a', 'b'] })?.text, '2 entries are not in step with Todo Tooling');
});

test('a due date reads in days from today', () => {
  const today = '2026-12-09';
  assert.deepEqual(dueLabel('2026-12-09', today), { text: 'Due today', isOverdue: false });
  assert.deepEqual(dueLabel('2026-12-10', today), { text: 'Due tomorrow', isOverdue: false });
  assert.deepEqual(dueLabel('2026-12-16', today), { text: 'Due in 7 days', isOverdue: false });
  assert.deepEqual(dueLabel('2026-12-08', today), { text: '1 day overdue', isOverdue: true });
  assert.deepEqual(dueLabel('2026-12-01', today), { text: '8 days overdue', isOverdue: true });
  assert.equal(dueLabel(null, today), null);
  assert.equal(dueLabel('soon', today), null);
});

test('Archive is chosen per account and uses a verified filing decision', () => {
  const choices = new Map([[archiveKey('one'), 'Legal']]);
  assert.deepEqual(removalChoice(choices.get(archiveKey('one'))!, FOLDERS), {
    outcome: 'file', folder: { folder: 'Legal', isNew: false }, label: 'Archive',
  });
  assert.deepEqual(removalChoice(choices.get(archiveKey('two')) ?? '', FOLDERS), {
    outcome: 'trash', folder: null, label: 'Delete',
  });
  assert.equal(removalChoice('Missing', FOLDERS), null);
  assert.equal(actionForKey('#'), 'trash', 'explicit Delete stays available');
});

test('Process starts narrower, keeps controls usable and stops at the original width', () => {
  assert.equal(processWidth(NaN), 196);
  assert.equal(processWidth(999), 246);
  assert.equal(processWidth(-10), 56);
  assert.equal(processWidth(125.7), 126);
  assert.equal(processWidth(56, true), 218);
  assert.equal(processWidth(235, true), 235);
});

test('Reply All keeps the sender and other To recipients first and never copies Bcc', () => {
  const mail = {
    to_addresses: ['ME@test.com', ' other@test.com ', 'Sender@test.com'],
    cc_addresses: ['Other@test.com', 'copy@test.com', 'Copy@test.com', 'me@test.com', 'second@test.com'],
    bcc_addresses: ['hidden@test.com'],
  };
  assert.deepEqual(replyAllRecipients('me@test.com', 'sender@test.com', mail), {
    to: ['sender@test.com', 'other@test.com'], cc: ['copy@test.com', 'second@test.com'],
  });
});

test('Reply All handles direct mail and mail originally sent by this account', () => {
  const mail = { to_addresses: ['me@test.com'], cc_addresses: [] };
  assert.deepEqual(replyAllRecipients('me@test.com', 'sender@test.com', mail), { to: ['sender@test.com'], cc: [] });
  assert.deepEqual(replyAllRecipients('me@test.com', 'me@test.com', { ...mail, cc_addresses: ['copy@test.com'] }),
    { to: ['copy@test.com'], cc: [] });
  assert.equal(replyAllRecipients('me@test.com', 'me@test.com', mail), null);
});

test('Reply All refuses an incomplete or ambiguous list', () => {
  assert.equal(replyAllRecipients('me@test.com', 'sender@test.com', { to_addresses: [] }), null);
  assert.equal(replyAllRecipients('me@test.com', null, { to_addresses: [], cc_addresses: [] }), null);
  assert.equal(replyAllRecipients('me@test.com', 'sender@test.com', {
    to_addresses: ['one@test.com,two@test.com'], cc_addresses: [],
  }), null);
});
