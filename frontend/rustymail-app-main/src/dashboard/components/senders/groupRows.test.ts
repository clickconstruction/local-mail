// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Email } from '../emailList/types.ts';
import { collapseGrouped, mailOf } from './groupRows.ts';
import { EMPTY_STORE, withGroupMode } from './senderPrefs.ts';

let nextUid = 100;
const mail = (address: string, name: string, subject: string, unread = false): Email => ({
  id: nextUid, uid: nextUid--, message_id: null, subject, from_address: address, from_name: name, to_addresses: [],
  date: null, internal_date: null, flags: unread ? [] : ['Seen'], body_text: null, has_attachments: false });

const tracking = 'tracking@parcels.example.test';
const orders = 'orders@parcels.example.test';
// Newest first, as the list hands it over.
const inbox = [
  mail('ada@freemail.example.test', 'Ada', 'Lunch'),
  mail(tracking, 'Parcels', 'Out for delivery', true),
  mail('news@weekly.example.test', 'Weekly', 'This week', true),
  mail(orders, 'Parcels', 'Thanks for your order'),
  mail(tracking, 'Parcels', 'Left the depot', true),
];
const kinds = (store = EMPTY_STORE) => collapseGrouped(inbox, store).map(item =>
  item.kind === 'mail' ? item.email.subject : `${item.group.label} x${item.group.emails.length} (${item.group.unread} unread)`);

test('with nothing grouped, every mail is its own row', () => {
  assert.deepEqual(kinds(), inbox.map(email => email.subject));
});

test('a grouped sender is one row, in the place of its newest mail, counting its unread mail', () => {
  assert.deepEqual(kinds(withGroupMode(EMPTY_STORE, tracking, 'sender')),
    ['Lunch', 'Parcels x2 (2 unread)', 'This week', 'Thanks for your order']);
});

test('a grouped domain joins its senders, and keeps their mail newest first', () => {
  const items = collapseGrouped(inbox, withGroupMode(EMPTY_STORE, orders, 'domain'));
  assert.deepEqual(kinds(withGroupMode(EMPTY_STORE, orders, 'domain')), ['Lunch', 'Parcels x3 (2 unread)', 'This week']);
  const group = items[1].kind === 'group' ? items[1].group : undefined;
  assert.equal(group?.by, 'domain');
  assert.deepEqual(group?.emails.map(email => email.subject), ['Out for delivery', 'Thanks for your order', 'Left the depot']);
});

test('a domain whose senders go by different names is named by its domain', () => {
  const mixed = [mail('a@joinery.example.test', 'Jonas', 'Quote'), mail('b@joinery.example.test', 'Mira', 'Invoice')];
  const [row] = collapseGrouped(mixed, withGroupMode(EMPTY_STORE, 'a@joinery.example.test', 'domain'));
  assert.equal(row.kind === 'group' && row.group.label, 'joinery.example.test');
});

test('a grouped sender with a single mail in the list keeps an ordinary row', () => {
  assert.deepEqual(kinds(withGroupMode(EMPTY_STORE, 'ada@freemail.example.test', 'sender')), inbox.map(email => email.subject));
});

test('no mail is lost or repeated when rows are collapsed', () => {
  const store = withGroupMode(EMPTY_STORE, orders, 'domain');
  const uids = mailOf(collapseGrouped(inbox, store)).map(email => email.uid).sort();
  assert.deepEqual(uids, inbox.map(email => email.uid).sort());
});
