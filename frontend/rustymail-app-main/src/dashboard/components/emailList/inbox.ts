// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
import type { Email } from './types';

export type InboxView = 'classic' | 'focus';
/** Sender controls and the two views are the Inbox's own. */
export const isInbox = (folder: string) => folder.toUpperCase() === 'INBOX';
export const viewKey = 'localmail.inbox.view';
// Where an earlier version kept the owner's category for a sender, in the browser.
// Sender controls take them over once (senders/importOldRules.ts).
export const rulesKey = 'localmail.inbox.senderGroups';
export const groups = ['people', 'notifications', 'newsletters'] as const;
export type Group = typeof groups[number];
export type Rules = Record<string, Group>;
export type Pages = Partial<Record<Group, number>>;
export type FocusRequest = { pages: Pages; filter: string };
/** What a row for all the mail of a grouped sender or domain says about itself. */
export interface RowGroup {
  /** `sender:<address>` or `domain:<domain>`. Its mails carry it as `group_key`. */
  key: string;
  by: 'sender' | 'domain';
  /** The sender's name, or the domain when its senders go by different names. */
  label: string;
  /** Every mail of the group, not only the ones listed with the page. */
  count: number;
  unread: number;
}
export interface Section {
  group: Group;
  page: number;
  /** Pages of rows. A grouped sender or domain is one row. */
  page_count: number;
  /** Mails in the section. */
  count: number;
  emails: Email[];
  groups: RowGroup[];
}

export function readView(value: string | null): InboxView {
  return value === 'focus' ? 'focus' : 'classic';
}

export function readRules(value: string | null): Rules {
  try {
    const entries = Object.entries(JSON.parse(value ?? '{}') as Rules);
    return Object.fromEntries(entries.filter(([key, group]) => /^[a-f0-9]{64}$/.test(key) && groups.includes(group)));
  } catch {
    return {};
  }
}

/** The saved choices the server did not take over. */
export function rulesLeft(rules: Rules, taken: string[]): Rules {
  return Object.fromEntries(Object.entries(rules).filter(([key]) => !taken.includes(key)));
}
