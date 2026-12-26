// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { describePrefs, groupChanged, notifyHelp, withPeopleHelp, withPeopleLocked } from './senderWords.ts';

test('"with People" is not a choice for people or priority senders, and says why', () => {
  assert.ok(withPeopleLocked({}, 'people'));
  assert.equal(withPeopleHelp({}, 'people'), 'Already listed with People');
  assert.ok(withPeopleLocked({ priority: true }, 'notifications'));
  assert.equal(withPeopleHelp({ priority: true }, 'notifications'), 'Priority mail is always with People');
  assert.equal(withPeopleLocked({ category: 'newsletters' }, 'people'), false);
});

test('"with People" says the sender keeps its category', () => {
  assert.equal(withPeopleHelp({ with_people: true }, 'newsletters'), 'Stays a newsletter, listed with People in Focus');
  assert.equal(withPeopleHelp({}, 'notifications'), 'Listed under Notifications in Focus');
});

test('the notification line tells an explicit choice from the default', () => {
  assert.equal(notifyHelp({}, 'people'), 'On for People');
  assert.equal(notifyHelp({}, 'newsletters'), 'Off for Newsletters unless you turn it on');
  assert.equal(notifyHelp({ priority: true }, 'notifications'), 'On for priority senders');
  assert.equal(notifyHelp({ notify: false }, 'people'), 'Off, set by you');
});

test('ungrouping one sender of a grouped domain says the others are separate again', () => {
  assert.equal(groupChanged('sender', 'Parcels', 'parcels.example.test', true),
    'Parcels is now one row; others at parcels.example.test are separate again');
  assert.equal(groupChanged('off', 'Parcels', 'parcels.example.test', true), 'Mail from parcels.example.test is one row per mail again');
  assert.equal(groupChanged('domain', 'Parcels', 'parcels.example.test', false), 'Everyone at parcels.example.test is now one row');
});

test('an adjusted sender is summed up in a few words', () => {
  assert.equal(describePrefs({ category: 'newsletters', grouped: true, notify: false }), 'Newsletters · one row · quiet');
  assert.equal(describePrefs({ priority: true }, 'parcels.example.test'), 'one row with parcels.example.test · priority');
});
