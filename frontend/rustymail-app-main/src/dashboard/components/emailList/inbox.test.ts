// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { folderCounts, readRules, readView, updateRule } from './inbox.ts';

test('Classic is the fallback and Focus requires a remembered choice', () => {
  for (const saved of [null, 'classic', '', 'garbage']) assert.equal(readView(saved), 'classic');
  assert.equal(readView('focus'), 'focus');
});

test('sender exceptions can be changed or reset independently', () => {
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  const before = updateRule({}, a, 'notifications');
  const after = updateRule(updateRule(before, b, 'people'), a, 'newsletters');
  assert.deepEqual(readRules(JSON.stringify(after)), { [a]: 'newsletters', [b]: 'people' });
  assert.deepEqual(updateRule(after, a), { [b]: 'people' });
  assert.equal(before[a], 'notifications');
  assert.deepEqual(readRules('invalid'), {});
  assert.deepEqual(readRules(JSON.stringify({ [a]: 'junk', plain: 'people' })), {});
});

test('a partially downloaded folder uses the server total and current local count', () => {
  const partial = { total_messages: 4592, cached_count: 3500 };
  assert.deepEqual(folderCounts(partial, 3520), { total: 4592, local: 3520 });
  assert.deepEqual(folderCounts(partial, 4600), { total: 4600, local: 4600 });
  assert.deepEqual(folderCounts(partial, undefined), { total: 4592, local: 3500 });
});

test('folder counts reflect local changes and distinguish an empty folder from missing data', () => {
  const full = { total_messages: 8579, cached_count: 8579 };
  assert.deepEqual(folderCounts(full, 8578), { total: 8578, local: 8578 });
  assert.deepEqual(folderCounts(full, undefined), { total: 8579, local: 8579 });
  assert.deepEqual(folderCounts(undefined, 0), { total: 0, local: 0 });
  assert.equal(folderCounts(undefined, undefined), undefined);
});
