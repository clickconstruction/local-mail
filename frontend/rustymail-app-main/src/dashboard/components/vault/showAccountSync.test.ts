// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askForAccountSync, takeAccountSyncAsk } from './showAccountSync.ts';

test('nothing is asked for until a screen asks', () => {
  assert.equal(takeAccountSyncAsk(), false);
});

test('an ask is answered once', () => {
  askForAccountSync();
  assert.equal(takeAccountSyncAsk(), true);
  assert.equal(takeAccountSyncAsk(), false);
});

test('asking twice before the section is drawn is still one ask', () => {
  askForAccountSync();
  askForAccountSync();
  assert.equal(takeAccountSyncAsk(), true);
  assert.equal(takeAccountSyncAsk(), false);
});
