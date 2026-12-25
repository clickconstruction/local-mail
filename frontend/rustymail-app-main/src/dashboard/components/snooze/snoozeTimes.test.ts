// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Run with: node --test src/dashboard/components/snooze/snoozeTimes.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presetsFor, readTyped, resolvedLabel, wakeGroup, wakeLabel } from './snoozeTimes.ts';

const at = (month: number, day: number, hour: number, minute = 0, year = 2026) => new Date(year, month - 1, day, hour, minute);
// Thursday 24 December 2026 is a weekday; the 25th is a Friday, the 26th a Saturday, the 27th a Sunday.
const thursdayMorning = at(12, 24, 10, 20);
const fridaySmallHours = at(12, 25, 0, 5);
const labels = (now: Date) => presetsFor(now).map((preset) => preset.label);
const typed = (text: string, now: Date) => readTyped(text, now)?.time;

test('a weekday morning offers the whole list, each at its own time', () => {
  assert.deepEqual(labels(thursdayMorning),
    ['Later today', 'This evening', 'Tomorrow', 'Tomorrow evening', 'This weekend', 'Next week', 'In a month']);
  const [later, evening, tomorrow, , weekend, nextWeek] = presetsFor(thursdayMorning);
  assert.deepEqual(later.time, at(12, 24, 13, 30));
  assert.deepEqual(evening.time, at(12, 24, 18));
  assert.deepEqual(tomorrow.time, at(12, 25, 9));
  assert.deepEqual(weekend.time, at(12, 26, 9));
  assert.deepEqual(nextWeek.time, at(12, 28, 9));
});

test('no preset is ever in the past or at the same moment as another', () => {
  for (let hour = 0; hour < 24; hour++) {
    for (let day = 21; day <= 27; day++) {
      const now = at(12, day, hour, 40);
      const times = presetsFor(now).map((preset) => preset.time.getTime());
      assert.ok(times.every((time) => time > now.getTime()), `${now}`);
      assert.equal(new Set(times).size, times.length, `${now}`);
    }
  }
});

test('just after midnight 9 AM is this morning, and nothing is offered for 3 AM', () => {
  assert.deepEqual(labels(fridaySmallHours), ['This morning', 'This evening', 'Tomorrow', 'Tomorrow evening', 'Next week', 'In a month']);
  assert.deepEqual(presetsFor(fridaySmallHours)[0].time, at(12, 25, 9));
});

test('in the evening there is no later today', () => {
  assert.deepEqual(labels(at(12, 24, 19, 40)), ['Tomorrow', 'Tomorrow evening', 'This weekend', 'Next week', 'In a month']);
});

test('on a Friday, tomorrow and this weekend are one row', () => {
  assert.equal(labels(at(12, 25, 11)).includes('This weekend'), false);
});

test('on the weekend there is no this weekend', () => {
  assert.equal(labels(at(12, 26, 11)).includes('This weekend'), false);
  assert.equal(labels(at(12, 27, 11)).includes('This weekend'), false);
});

test('a typed day alone means its morning', () => {
  assert.deepEqual(typed('sat', thursdayMorning), at(12, 26, 9));
  assert.deepEqual(typed('tomorrow', thursdayMorning), at(12, 25, 9));
  assert.deepEqual(typed('jan 15', thursdayMorning), at(1, 15, 9, 0, 2027));
  assert.deepEqual(typed('15 January', thursdayMorning), at(1, 15, 9, 0, 2027));
  assert.deepEqual(typed('next week', thursdayMorning), at(12, 28, 9));
});

test('a typed day with a time', () => {
  assert.deepEqual(typed('mon, jan 18 1:14 pm', thursdayMorning), at(1, 18, 13, 14, 2027));
  assert.deepEqual(typed('mon, jan 18', thursdayMorning), at(1, 18, 9, 0, 2027));
  assert.deepEqual(typed('jan 16 1:14 pm', thursdayMorning), at(1, 16, 13, 14, 2027));
  assert.deepEqual(typed('Sunday at 10am', thursdayMorning), at(12, 27, 10));
  assert.deepEqual(typed('tomorrow 15:30', thursdayMorning), at(12, 25, 15, 30));
  assert.deepEqual(typed('2027-01-05 4pm', thursdayMorning), at(1, 5, 16, 0, 2027));
});

test('today’s own name is today while the time is still ahead', () => {
  assert.deepEqual(typed('fri 3pm', fridaySmallHours), at(12, 25, 15));
  assert.deepEqual(typed('fri', fridaySmallHours), at(12, 25, 9));
  assert.deepEqual(typed('fri 3pm', at(12, 25, 16)), at(1, 1, 15, 0, 2027));
  assert.deepEqual(typed('next fri 3pm', fridaySmallHours), at(1, 1, 15, 0, 2027));
});

test('a time alone is today’s, or tomorrow’s once it has passed', () => {
  assert.deepEqual(typed('3pm', thursdayMorning), at(12, 24, 15));
  assert.deepEqual(typed('9am', thursdayMorning), at(12, 25, 9));
  assert.deepEqual(typed('noon', thursdayMorning), at(12, 24, 12));
});

test('“in” counts from now, and whole days land on a morning', () => {
  assert.deepEqual(typed('in 2 hours', thursdayMorning), at(12, 24, 12, 20));
  assert.deepEqual(typed('in 90 min', thursdayMorning), at(12, 24, 11, 50));
  assert.deepEqual(typed('in 3 days', thursdayMorning), at(12, 27, 9));
  assert.deepEqual(typed('in 1 month', thursdayMorning), at(1, 24, 9, 0, 2027));
});

test('what cannot be read says so, and a passed time is refused', () => {
  assert.equal(readTyped('', thursdayMorning), undefined);
  assert.equal(readTyped('   ', thursdayMorning), undefined);
  assert.match(readTyped('whenever', thursdayMorning)?.problem ?? '', /Try/);
  assert.match(readTyped('sat 25:00', thursdayMorning)?.problem ?? '', /Try/);
  assert.match(readTyped('mon 9', thursdayMorning)?.problem ?? '', /Try/);
  assert.match(readTyped('today 8am', thursdayMorning)?.problem ?? '', /passed/);
  assert.match(readTyped('2026-12-01', thursdayMorning)?.problem ?? '', /passed/);
});

test('a month and day already behind us are next year’s', () => {
  assert.deepEqual(typed('dec 1', thursdayMorning), at(12, 1, 9, 0, 2027));
});

test('how a wake time is said', () => {
  assert.equal(resolvedLabel(at(12, 26, 9), thursdayMorning), 'Sat 9:00 AM');
  assert.equal(resolvedLabel(at(1, 25, 9, 0, 2027), thursdayMorning), 'Mon, Jan 25, 9:00 AM');
  assert.equal(resolvedLabel(at(12, 1, 9, 0, 2027), thursdayMorning), 'Wed, Dec 1, 2027, 9:00 AM');
  assert.equal(wakeLabel(at(12, 24, 18), thursdayMorning), 'today 6:00 PM');
  assert.equal(wakeLabel(at(12, 25, 9), thursdayMorning), 'tomorrow 9:00 AM');
  assert.equal(wakeLabel(at(12, 28, 9), thursdayMorning), 'Mon 9:00 AM');
});

test('the Snoozed list groups by how soon', () => {
  assert.equal(wakeGroup(at(12, 24, 18), thursdayMorning), 'Today');
  assert.equal(wakeGroup(at(12, 25, 9), thursdayMorning), 'Tomorrow');
  assert.equal(wakeGroup(at(12, 28, 9), thursdayMorning), 'This week');
  assert.equal(wakeGroup(at(1, 25, 9, 0, 2027), thursdayMorning), 'Later');
});
