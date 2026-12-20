// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changedAccounts,
  forgetProblem,
  isAlreadyShown,
  recoveryKeyProblem,
  reportInWords,
  signInProblem,
  vaultStanding,
} from './vaultLogic.ts';
import type { SyncReport, VaultStatus } from './vaultTypes.ts';

const status = (changes: Partial<VaultStatus>): VaultStatus => ({
  has_key: true,
  is_on: true,
  is_signed_in: true,
  revision: 3,
  synced_at: '2026-12-20T10:00:00Z',
  last_error: null,
  restart_needed: false,
  ...changes,
});

const report = (changes: Partial<SyncReport>): SyncReport => ({
  added: [],
  updated: [],
  removed: [],
  problems: [],
  uploaded: false,
  revision: 3,
  restart_needed: false,
  ...changes,
});

// A made-up key, written the way the server shows one: sixteen groups of four.
const KEY_GROUPS: string[] = Array.from({ length: 16 }, () => '0A1B');
const MADE_UP_KEY = KEY_GROUPS.join('-');

test('account sync says how it stands', () => {
  assert.deepEqual(vaultStanding(status({ has_key: false, is_signed_in: false })), { label: 'Not set up', tone: 'off' });
  assert.deepEqual(vaultStanding(status({ has_key: false })), { label: 'Not set up', tone: 'off' });
  assert.deepEqual(vaultStanding(status({ is_signed_in: false })), { label: 'Not signed in', tone: 'off' });
  assert.deepEqual(vaultStanding(status({ is_on: false })), { label: 'Off', tone: 'off' });
  assert.deepEqual(vaultStanding(status({ last_error: 'Todo Tooling could not be reached: timed out' })), {
    label: 'On, but not working',
    tone: 'problem',
  });
  assert.deepEqual(vaultStanding(status({})), { label: 'On', tone: 'working' });
});

test('a sync is told in words, one line for each thing it did', () => {
  assert.deepEqual(reportInWords(report({})), ['Nothing to change']);
  assert.deepEqual(reportInWords(report({ added: ['dana@example.test'] })), ['Added dana@example.test']);
  assert.deepEqual(
    reportInWords(
      report({
        added: ['dana@example.test', 'lee@example.test'],
        updated: ['kim@example.test'],
        removed: ['old@example.test'],
        uploaded: true,
        problems: ['sam@example.test could not be added: the address is already in use'],
      })
    ),
    [
      'Added dana@example.test, lee@example.test',
      'Updated kim@example.test',
      'Removed old@example.test',
      'Sent this computer’s changes to Todo Tooling',
      'sam@example.test could not be added: the address is already in use',
    ]
  );
});

test('the account list is read again only when a sync changed it', () => {
  assert.equal(changedAccounts(report({})), false);
  assert.equal(changedAccounts(report({ uploaded: true, problems: ['made-up problem'] })), false);
  assert.equal(changedAccounts(report({ added: ['dana@example.test'] })), true);
  assert.equal(changedAccounts(report({ updated: ['dana@example.test'] })), true);
  assert.equal(changedAccounts(report({ removed: ['dana@example.test'] })), true);
});

test('a failed sync the standing already tells of is shown once', () => {
  const refused = 'Todo Tooling refused: the token was not accepted';
  assert.equal(isAlreadyShown(new Error(`Bad request: ${refused}`), status({ last_error: refused })), true);
  assert.equal(isAlreadyShown(new Error('Bad request: something else'), status({ last_error: refused })), false);
  assert.equal(isAlreadyShown(new Error(`Bad request: ${refused}`), status({})), false);
});

test('a sign-in is tried only with an email and a password', () => {
  assert.equal(signInProblem('dana@example.test', 'made-up'), null);
  assert.equal(signInProblem('  ', 'made-up'), 'Enter the email you use at Todo Tooling.');
  assert.equal(signInProblem('dana@example.test', ''), 'Enter the password.');
});

test('a recovery key is tried only when it is whole', () => {
  assert.equal(recoveryKeyProblem(MADE_UP_KEY), null);
  assert.equal(recoveryKeyProblem(` ${KEY_GROUPS.join(' ').toLowerCase()} `), null);
  assert.equal(recoveryKeyProblem(KEY_GROUPS.join('')), null);
  assert.equal(recoveryKeyProblem('  '), 'Enter the recovery key.');
  assert.equal(recoveryKeyProblem(MADE_UP_KEY.slice(1)), 'A recovery key has 64 letters and digits.');
  assert.equal(recoveryKeyProblem(`${MADE_UP_KEY}0`), 'A recovery key has 64 letters and digits.');
});

test('an account is removed everywhere only by its full address', () => {
  assert.equal(forgetProblem(' dana@example.test '), null);
  assert.equal(forgetProblem(''), 'Enter the account’s full address.');
  assert.equal(forgetProblem('dana'), 'Enter the account’s full address.');
  assert.equal(forgetProblem('dana@'), 'Enter the account’s full address.');
  assert.equal(forgetProblem('@example.test'), 'Enter the account’s full address.');
  assert.equal(forgetProblem('dana@example@test'), 'Enter the account’s full address.');
});
