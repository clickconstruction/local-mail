// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import type { Email } from '../EmailBody';

// Never turn a header containing multiple recipients into a prefilled compose field.
export function mailbox(value: string) {
  if (/[\r\n]/.test(value)) return '';
  const addr = value.trim().match(/^(?:[^<>]*<([^<>]+)>|([^<>]+))$/);
  const email = (addr?.[1] ?? addr?.[2] ?? '').trim();
  return /^[^\s@,;:"<>\\\p{Cc}]+@[^\s@,;:"<>\\\p{Cc}]+$/u.test(email) ? email : '';
}

export function cachedMetadata(email: Partial<Email>, folder: string) {
  const fields = ['uid', 'message_id', 'subject', 'from_name', 'from_address', 'to_addresses',
    'cc_addresses', 'bcc_addresses', 'date', 'internal_date', 'in_reply_to', 'references_header',
    'flags', 'size', 'has_attachments', 'cached_at'];
  const entries = Object.entries(email).filter(([key]) => fields.includes(key));
  return JSON.stringify({ folder, ...Object.fromEntries(entries) }, null, 2);
}

export interface HeaderData {
  headers: { raw: string; to?: string[]; cc?: string[]; bcc: string[]; reply_to: string[] } | null;
  sent_bcc?: string[] | null;
}

export function visibleBcc(cached: string[] | undefined, result?: HeaderData) {
  const addresses = result?.headers?.bcc;
  if (addresses?.length) return addresses;
  if (cached?.length) return cached;
  return result?.sent_bcc ?? [];
}
