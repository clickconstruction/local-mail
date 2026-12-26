// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { RowGroup } from '../emailList/inbox.ts';
import type { Email } from '../emailList/types.ts';
import { collapseByKey, searchPersonFor } from './groupRows.ts';

let nextUid = 100;
const mail = (subject: string, group_key?: string): Email => ({
  id: nextUid, uid: nextUid--, message_id: null, subject, from_address: 'someone@example.test', from_name: null, to_addresses: [],
  date: null, internal_date: null, flags: [], body_text: null, has_attachments: false, group_key });

const parcels: RowGroup = { key: 'domain:parcels.example.test', by: 'domain', label: 'Parcels', count: 9, unread: 2 };
const weekly: RowGroup = { key: 'sender:news@weekly.example.test', by: 'sender', label: 'Weekly', count: 2, unread: 0 };
// A page as the server hands it over: newest first, a group's mails together.
const page = [
  mail('Lunch'),
  mail('Out for delivery', parcels.key),
  mail('Thanks for your order', parcels.key),
  mail('This week', weekly.key),
  mail('Last week', weekly.key),
  mail('Invoice'),
];
const rows = (groups: RowGroup[]) => collapseByKey(page, groups).map(item =>
  item.kind === 'mail' ? item.email.subject : `${item.group.label}: ${item.group.emails.length} of ${item.group.count}, ${item.group.unread} unread`);

test('a group is one row in the place of its first mail, with the counts the server gave', () => {
  assert.deepEqual(rows([parcels, weekly]), ['Lunch', 'Parcels: 2 of 9, 2 unread', 'Weekly: 2 of 2, 0 unread', 'Invoice']);
});

test('a mail whose group the page does not describe keeps its own row', () => {
  assert.deepEqual(rows([weekly]), ['Lunch', 'Out for delivery', 'Thanks for your order', 'Weekly: 2 of 2, 0 unread', 'Invoice']);
  assert.deepEqual(rows([]), page.map(email => email.subject));
});

test('the page is not changed by laying it out twice', () => {
  const first = collapseByKey(page, [parcels]);
  const second = collapseByKey(page, [parcels]);
  assert.deepEqual(first, second);
  assert.equal(first.find(item => item.kind === 'group')?.group.emails.length, 2);
});

test('Search is asked for the sender, or for everyone at the domain', () => {
  assert.equal(searchPersonFor({ ...weekly, emails: [] }), 'news@weekly.example.test');
  assert.equal(searchPersonFor({ ...parcels, emails: [] }), '@parcels.example.test');
});
