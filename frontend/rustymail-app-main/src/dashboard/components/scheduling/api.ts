// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { delivery, type Connection } from './server';
import { API_BASE_URL } from '../../../config/api';
import { authFetch } from '../../api/authFetch';
import type { SendEmailRequest } from '../../api/emails';

const endpoint = API_BASE_URL + '/dashboard/emails/scheduled';
export const scheduleKey = (account: string) => ['scheduled-mail', account] as const;
export type Schedule = {
  id: number;
  at: number;
  keep_awake: boolean;
  awake_active: boolean;
  scheduled?: boolean;
  retry_count?: number;
  server?: Connection;
  status: 'uncertain' | 'scheduled' | 'pending' | 'sending' | 'failed';
};
export type ScheduledMessage = Schedule & { message: SendEmailRequest };

export async function scheduleEmail(account: string, message: SendEmailRequest, at: string, requestId: string, keepAwake: boolean, replace?: number, server?: Connection) {
  if (server) {
    if (replace != null && replace >= 0) throw new Error('Cannot move a schedule between servers.');
    const result = await delivery<{scheduled: boolean}>(account, 'schedule', {
      connection: server.connection, message, send_at: new Date(at).toISOString(), request_id: requestId,
      id: replace == null ? undefined : -replace,
    });
    if (result.scheduled !== true) throw new Error('Check Outbox before trying again.');
    return false;
  }
  if (replace != null && replace <= 0) throw new Error('Remote schedule needs a server.');
  const res = await authFetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account_email: account, message, send_at: new Date(at).toISOString(), request_id: requestId, keep_awake: keepAwake, replace }),
  });
  if (res.status === 400) throw new Error('Check the time, recipients and any existing schedule before trying again.');
  const result = res.ok && await res.json();
  if (result.scheduled !== true) throw new Error('Check Outbox before trying again.');
  return result.awake_active === true;
}

export async function setKeepAwake(account: string, id: number, enabled: boolean) {
  const res = await authFetch(endpoint + '/' + id + '/awake', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account_email: account, enabled }),
  });
  if (!res.ok) throw new Error('Could not change sleep prevention. Check Outbox.');
}

export async function listScheduled(account: string, details: boolean, signal: AbortSignal) {
  const url = endpoint + '?' + new URLSearchParams({ account_email: account, details: String(details), outbox: 'true' });
  const res = await authFetch(url, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error('Could not load Outbox.');
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error('Scheduled is unavailable.');
  return rows as ScheduledMessage[];
}

export async function cancelScheduled(account: string, id: number, server?: Connection) {
  if (id < 0 && server) {
    const result = await delivery<{removed: boolean}>(account, 'cancel', { connection: server.connection, id: -id });
    if (!result.removed) throw new Error('Cancellation unconfirmed.');
    return;
  }
  if (id <= 0 || server) throw new Error('Check Outbox.');
  const res = await authFetch(endpoint + '/' + id + '?account_email=' + encodeURIComponent(account), { method: 'DELETE' });
  if (res.status !== 204) throw new Error('Cancellation unconfirmed. Check Outbox and Sent.');
}
