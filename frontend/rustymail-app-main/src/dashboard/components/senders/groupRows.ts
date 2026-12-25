// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Turns a list of mail, newest first, into the rows of the list: one row per mail,
// and one row for all the mail of a sender or domain the owner has grouped.

import type { Email } from '../emailList/types';
import { domainOf, groupKeyFor, type SenderPrefStore } from './senderPrefs';

export interface SenderGroup {
  /** `sender:<address>` or `domain:<domain>`. */
  key: string;
  by: 'sender' | 'domain';
  /** The sender's name, or the domain when its senders go by different names. */
  label: string;
  /** Newest first. */
  emails: Email[];
  unread: number;
}

export type ListItem = { kind: 'mail'; email: Email } | { kind: 'group'; group: SenderGroup };

export const isUnread = (email: Email) => !email.flags.includes('Seen');

const senderName = (email: Email) => email.from_name?.trim() || email.from_address?.trim() || 'Unknown sender';

function labelFor(key: string, emails: Email[]): string {
  const names = new Set(emails.map(senderName));
  if (names.size === 1 || key.startsWith('sender:')) return senderName(emails[0]);
  return domainOf(emails[0].from_address);
}

/**
 * A group takes the place of its newest mail, so the list stays newest first.
 * A grouped sender with a single mail in the list keeps its ordinary row.
 */
export function collapseGrouped(emails: Email[], store: SenderPrefStore): ListItem[] {
  const members = new Map<string, Email[]>();
  for (const email of emails) {
    const key = groupKeyFor(store, email.from_address);
    if (key) members.set(key, [...(members.get(key) ?? []), email]);
  }
  const placed = new Set<string>();
  const items: ListItem[] = [];
  for (const email of emails) {
    const key = groupKeyFor(store, email.from_address);
    const group = key ? members.get(key) ?? [] : [];
    if (!key || group.length < 2) {
      items.push({ kind: 'mail', email });
    } else if (!placed.has(key)) {
      placed.add(key);
      items.push({ kind: 'group', group: {
        key, by: key.startsWith('domain:') ? 'domain' : 'sender', label: labelFor(key, group),
        emails: group, unread: group.filter(isUnread).length } });
    }
  }
  return items;
}

/** Every mail of the rows, in list order: what a page of rows holds. */
export const mailOf = (items: ListItem[]): Email[] =>
  items.flatMap(item => item.kind === 'mail' ? [item.email] : item.group.emails);
