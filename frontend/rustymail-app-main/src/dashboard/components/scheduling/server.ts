// SPDX-License-Identifier: MPL-2.0
import { useQuery } from '@tanstack/react-query';
import { API_BASE_URL } from '../../../config/api';
import { authFetch } from '../../api/authFetch';
import type { ScheduledMessage } from './api';

export const names = { cloud: 'Local Mail Cloud', docker: 'My server', supabase: 'Supabase' };
export type Kind = keyof typeof names;
export type Connection = { connection: string; kind: Kind; endpoint: string };
export type Health = { active: boolean; healthy: boolean };
export const configKey = (account: string) => ['delivery-server', account] as const;
export async function delivery<T>(account: string, action: string, body: object, signal?: AbortSignal): Promise<T> {
  const response = await authFetch(API_BASE_URL + '/dashboard/emails/delivery/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, cache: 'no-store',
    body: JSON.stringify({ ...body, account_email: account }),
  });
  if (!response.ok) throw new Error('Delivery server request failed.');
  return response.json();
}
export function useConnection(account: string) {
  return useQuery({
    queryKey: configKey(account), enabled: !!account, retry: false, staleTime: 30000,
    queryFn: async ({signal}) => {
      const row = await delivery<Connection>(account, 'config', {}, signal);
      return row?.connection ? row : null;
    }
  });
}
export async function remoteList(account: string, server: Connection, details: boolean, signal: AbortSignal) {
  const rows = await delivery<ScheduledMessage[]>(account, 'list', { connection: server.connection, details }, signal);
  return rows.map(row => {
    if (!Number.isSafeInteger(row.id) || row.id <= 0 || !Number.isFinite(row.at) ||
        !['scheduled', 'sending', 'failed', 'uncertain'].includes(row.status) ||
        (details && (!row.message || !Array.isArray(row.message.to) || typeof row.message.subject !== 'string' ||
          typeof row.message.body !== 'string'))) throw new Error('Invalid scheduled message');
    // Negative IDs are UI-only. They can never address a row in the local outbox.
    if (details) {
      const m = row.message;
      for (const recipients of [m.to, m.cc ?? [], m.bcc ?? []]) {
        if (!Array.isArray(recipients) || recipients.some(x => typeof x !== 'string')) throw new Error('Invalid recipient');
      }
      for (const text of [m.body_html, m.in_reply_to, m.references]) {
        if (text != null && typeof text !== 'string') throw new Error('Invalid message');
      }
    }
    return { ...row, id: -row.id, server, keep_awake: false, awake_active: false };
  });
}
