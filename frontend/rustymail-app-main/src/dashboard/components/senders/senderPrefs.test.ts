// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_STORE, adjustedIn, domainCovers, domainOf, groupKeyFor, groupModeFor, isAdjusted, isSharedProvider, notifies, prefsFor,
  hasChanges, readStore, resetSender, sectionFor, storeChanges, withGroupMode, withSender } from './senderPrefs.ts';

const tracking = 'tracking@parcels.example.test';
const orders = 'Orders@Parcels.Example.Test';
const shared = ['freemail.example.test'];

test('an address is read without regard to case, and a domain covers its subdomains', () => {
  assert.equal(domainOf(orders), 'parcels.example.test');
  assert.equal(domainOf('no address'), '');
  assert.ok(domainCovers('parcels.example.test', 'mail.parcels.example.test'));
  assert.equal(domainCovers('parcels.example.test', 'notparcels.example.test'), false);
  assert.deepEqual(prefsFor(withSender(EMPTY_STORE, orders, { priority: true }), 'orders@parcels.example.test'), { priority: true });
});

test('grouping by domain is refused for shared mail providers and their subdomains only', () => {
  assert.ok(isSharedProvider('freemail.example.test', shared));
  assert.ok(isSharedProvider('eu.freemail.example.test', shared));
  assert.equal(isSharedProvider('parcels.example.test', shared), false);
});

test('a sender can be one row, and one sender does not group another', () => {
  const store = withGroupMode(EMPTY_STORE, tracking, 'sender');
  assert.equal(groupModeFor(store, tracking), 'sender');
  assert.equal(groupKeyFor(store, tracking), 'sender:' + tracking);
  assert.equal(groupModeFor(store, orders), 'off');
  assert.equal(groupKeyFor(store, orders), undefined);
});

test('a grouped domain puts all its senders in one row and wins over a sender\'s own grouping', () => {
  const store = withGroupMode(withGroupMode(EMPTY_STORE, tracking, 'sender'), orders, 'domain');
  assert.equal(groupModeFor(store, tracking), 'domain');
  assert.equal(groupKeyFor(store, tracking), groupKeyFor(store, orders));
  assert.equal(groupKeyFor(store, 'x@mail.parcels.example.test'), 'domain:parcels.example.test');
  assert.equal(groupKeyFor(store, 'x@elsewhere.example.test'), undefined);
});

test('leaving a grouped domain from any of its senders ungroups the whole domain', () => {
  const grouped = withGroupMode(EMPTY_STORE, orders, 'domain');
  const off = withGroupMode(grouped, tracking, 'off');
  assert.deepEqual(off, EMPTY_STORE);
  const bySender = withGroupMode(grouped, tracking, 'sender');
  assert.equal(groupModeFor(bySender, tracking), 'sender');
  assert.equal(groupModeFor(bySender, orders), 'off');
});

test('a setting put back to automatic leaves no trace, and a store is never changed in place', () => {
  const set = withSender(EMPTY_STORE, tracking, { category: 'newsletters', priority: true });
  assert.ok(isAdjusted(set, tracking));
  const cleared = withSender(set, tracking, { category: undefined, priority: false });
  assert.deepEqual(cleared, EMPTY_STORE);
  assert.equal(isAdjusted(cleared, tracking), false);
  assert.deepEqual(EMPTY_STORE, { senders: {}, grouped_domains: [] });
  assert.deepEqual(prefsFor(set, tracking), { category: 'newsletters', priority: true });
});

test('notifications remember an explicit off as well as an explicit on', () => {
  const quiet = withSender(EMPTY_STORE, tracking, { notify: false });
  assert.deepEqual(prefsFor(quiet, tracking), { notify: false });
  assert.deepEqual(withSender(quiet, tracking, { notify: undefined }), EMPTY_STORE);
});

test('reset returns a sender to automatic in everything, its domain\'s grouping included', () => {
  const store = withGroupMode(withSender(EMPTY_STORE, tracking, { category: 'people', notify: false }), tracking, 'domain');
  assert.deepEqual(resetSender(store, tracking), EMPTY_STORE);
});

test('the owner\'s category beats the automatic one, and priority or "with People" move mail without changing what it is', () => {
  assert.equal(sectionFor({}, 'notifications'), 'notifications');
  assert.equal(sectionFor({ category: 'newsletters' }, 'people'), 'newsletters');
  assert.equal(sectionFor({ category: 'newsletters', with_people: true }, 'people'), 'people');
  assert.equal(sectionFor({ priority: true }, 'notifications'), 'people');
});

test('people and priority senders notify unless told otherwise; the rest stay quiet unless told otherwise', () => {
  assert.equal(notifies({}, 'people'), true);
  assert.equal(notifies({}, 'newsletters'), false);
  assert.equal(notifies({ category: 'newsletters' }, 'people'), false);
  assert.equal(notifies({ priority: true }, 'notifications'), true);
  assert.equal(notifies({ with_people: true }, 'notifications'), false);
  assert.equal(notifies({ priority: true, notify: false }, 'notifications'), false);
  assert.equal(notifies({ notify: true }, 'newsletters'), true);
});

test('preferences from the server are read, and anything unreadable is left out', () => {
  const store = withGroupMode(withSender(EMPTY_STORE, tracking, { category: 'newsletters', notify: false }), tracking, 'domain');
  assert.deepEqual(readStore(JSON.parse(JSON.stringify(store))), store);
  assert.deepEqual(readStore(null), EMPTY_STORE);
  assert.deepEqual(readStore('not an object'), EMPTY_STORE);
  assert.deepEqual(readStore({ senders: { 'UPPER@example.test': { priority: true }, plain: { priority: true },
    'a@example.test': { category: 'junk', priority: 'yes' }, 'b@example.test': { grouped: true } }, grouped_domains: ['x.example.test', 7, ''] }),
    { senders: { 'b@example.test': { grouped: true } }, grouped_domains: ['x.example.test'] });
});

test('only what differs is sent to the server', () => {
  const before = withGroupMode(withSender(withSender(EMPTY_STORE, tracking, { priority: true }), orders, { category: 'people' }), orders, 'domain');
  assert.equal(hasChanges(storeChanges(before, before)), false);
  const after = withSender(withGroupMode(before, orders, 'off'), tracking, { priority: true, notify: false });
  assert.deepEqual(storeChanges(before, after), {
    senders: { [tracking]: { priority: true, notify: false } },
    grouped_domains: { 'parcels.example.test': false },
  });
  assert.deepEqual(storeChanges(after, resetSender(after, orders)), { senders: { [orders.toLowerCase()]: null }, grouped_domains: {} });
  assert.deepEqual(storeChanges(EMPTY_STORE, withGroupMode(EMPTY_STORE, orders, 'domain')),
    { senders: {}, grouped_domains: { 'parcels.example.test': true } });
});

test('the adjusted list names each sender once, and a grouped domain only when none of them is at it', () => {
  assert.deepEqual(adjustedIn(EMPTY_STORE), { addresses: [], loneDomains: [] });
  const grouped = withGroupMode(EMPTY_STORE, orders, 'domain');
  assert.deepEqual(adjustedIn(grouped), { addresses: [], loneDomains: ['parcels.example.test'] });
  assert.deepEqual(adjustedIn(withSender(grouped, tracking, { priority: true })), { addresses: [tracking], loneDomains: [] });
});
