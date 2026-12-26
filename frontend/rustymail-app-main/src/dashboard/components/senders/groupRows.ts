// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Turns a page of Inbox mail into the rows of the list: one row per mail, and one
// row for the mail of a sender or domain the owner has grouped. The server decides
// which mail is grouped, before it cuts the pages; this only lays the page out.

import type { RowGroup } from '../emailList/inbox';
import type { Email } from '../emailList/types';

export interface SenderGroup extends RowGroup {
  /** The group's newest mails, newest first: the ones listed with the page. */
  emails: Email[];
}

export type ListItem = { kind: 'mail'; email: Email } | { kind: 'group'; group: SenderGroup };

export const isUnread = (email: Email) => !email.flags.includes('Seen');

/**
 * A group takes the place of its first mail on the page. A mail whose group the
 * page does not describe keeps its ordinary row.
 */
export function collapseByKey(emails: Email[], groups: RowGroup[]): ListItem[] {
  const described = new Map(groups.map(group => [group.key, group]));
  const placed = new Map<string, SenderGroup>();
  const items: ListItem[] = [];
  for (const email of emails) {
    const described_group = email.group_key ? described.get(email.group_key) : undefined;
    if (!described_group) {
      items.push({ kind: 'mail', email });
      continue;
    }
    const group = placed.get(described_group.key);
    if (group) {
      group.emails.push(email);
    } else {
      const started: SenderGroup = { ...described_group, emails: [email] };
      placed.set(started.key, started);
      items.push({ kind: 'group', group: started });
    }
  }
  return items;
}

/** What "All mail in Search" looks for: the sender, or everyone at the domain. */
export const searchPersonFor = (group: SenderGroup): string =>
  group.by === 'domain' ? '@' + group.key.slice('domain:'.length) : group.key.slice('sender:'.length);
