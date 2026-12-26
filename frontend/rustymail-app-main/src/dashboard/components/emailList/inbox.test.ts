// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readRules, readView, rulesLeft } from './inbox.ts';

test('Classic is the fallback and Focus requires a remembered choice', () => {
  for (const saved of [null, 'classic', '', 'garbage']) assert.equal(readView(saved), 'classic');
  assert.equal(readView('focus'), 'focus');
});

test('saved sender categories are read back, and anything else is left out', () => {
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  assert.deepEqual(readRules(JSON.stringify({ [a]: 'newsletters', [b]: 'people' })), { [a]: 'newsletters', [b]: 'people' });
  assert.deepEqual(readRules('invalid'), {});
  assert.deepEqual(readRules(JSON.stringify({ [a]: 'junk', plain: 'people' })), {});
});

test('the browser forgets only the saved choices the server took over', () => {
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  assert.deepEqual(rulesLeft({ [a]: 'people', [b]: 'newsletters' }, [a]), { [b]: 'newsletters' });
  assert.deepEqual(rulesLeft({ [a]: 'people' }, [a, b]), {});
});
