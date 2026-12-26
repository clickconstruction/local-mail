// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SNOOZED_VIEW, SNOOZE_CHECK_MS, backTitle, byMessageId, canSnoozeIn, isAsleep, isBack, isFreshlyBack, isSnoozedView, mailFolder,
  newlyBack, nextCheckMs,
  type Snooze,
} from './snoozeState.ts';

function snooze(changes: Partial<Snooze> = {}): Snooze {
  return {
    id: 1, account_id: 'rowan@harborlane.example', message_id: '<one@harborlane.example>', uid: 7, subject: 'Lease renewal',
    from_name: 'Maya Okafor', wake_at: '2027-01-04T09:00:00Z', created_at: '2027-01-01T10:00:00Z',
    returned_at: null, returned_because: null, seen_at: null, missed: false, ...changes,
  };
}
const back = (changes: Partial<Snooze> = {}) => snooze({ returned_at: '2027-01-04T09:00:00Z', returned_because: 'time', ...changes });

test('the Snoozed list is a view of Inbox mail, not a folder', () => {
  assert.equal(isSnoozedView(SNOOZED_VIEW), true);
  assert.equal(isSnoozedView('INBOX'), false);
  assert.equal(mailFolder(SNOOZED_VIEW), 'INBOX');
  assert.equal(mailFolder('Archive'), 'Archive');
});

test('only Inbox mail can be snoozed, and the Snoozed list can change it', () => {
  assert.equal(canSnoozeIn('INBOX'), true);
  assert.equal(canSnoozeIn('Inbox'), true);
  assert.equal(canSnoozeIn(SNOOZED_VIEW), true);
  assert.equal(canSnoozeIn('Archive'), false);
  assert.equal(canSnoozeIn('INBOX.Sent'), false);
});

test('a snooze is asleep until it has come back', () => {
  assert.equal(isAsleep(snooze()), true);
  assert.equal(isBack(snooze()), false);
  assert.equal(isAsleep(back()), false);
  assert.equal(isBack(back()), true);
  assert.equal(isAsleep(undefined), false);
  assert.equal(isBack(undefined), false);
});

test('a mail that is back draws the eye until it has been opened', () => {
  assert.equal(isFreshlyBack(back()), true);
  assert.equal(isFreshlyBack(back({ seen_at: '2027-01-04T09:05:00Z' })), false);
  assert.equal(isFreshlyBack(snooze()), false);
  assert.equal(isFreshlyBack(undefined), false);
});

test('snoozes are found by the Message-ID of their mail', () => {
  const found = byMessageId([snooze(), snooze({ id: 2, message_id: '<two@harborlane.example>' })]);
  assert.equal(found.get('<two@harborlane.example>')?.id, 2);
  assert.equal(found.get('<none@harborlane.example>'), undefined);
});

test('each return is new once, and the oldest is said first', () => {
  const all = [
    snooze({ id: 1 }),
    back({ id: 2, returned_at: '2027-01-04T10:00:00Z' }),
    back({ id: 3, returned_at: '2027-01-04T09:00:00Z' }),
    back({ id: 4 }),
  ];
  assert.deepEqual(newlyBack(all, new Set([4])).map((one) => one.id), [3, 2]);
  assert.deepEqual(newlyBack(all, new Set([2, 3, 4])), []);
});

test('the words for a return say why it came back', () => {
  assert.equal(backTitle(back()), 'Back from snooze');
  assert.equal(backTitle(back({ returned_because: 'reply' })), 'Back early: a reply arrived');
  assert.equal(backTitle(back({ returned_because: 'asked' })), 'Back in the Inbox');
});

test('the server is asked again at the next wake-up, or at the regular check if none is near', () => {
  const now = Date.parse('2027-01-04T08:59:50Z');
  assert.equal(nextCheckMs(undefined, now), SNOOZE_CHECK_MS);
  assert.equal(nextCheckMs([snooze({ wake_at: '2027-01-06T09:00:00Z' })], now), SNOOZE_CHECK_MS);
  assert.equal(nextCheckMs([snooze(), snooze({ id: 2, wake_at: '2027-01-06T09:00:00Z' })], now), 10_500);
  // A wake-up whose time has passed is asked about at once, and one that is back is not waited for.
  assert.equal(nextCheckMs([snooze({ wake_at: '2027-01-04T08:00:00Z' })], now), 500);
  assert.equal(nextCheckMs([back()], now), SNOOZE_CHECK_MS);
});
