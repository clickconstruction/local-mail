// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localInput, presets, validateTime } from './times.ts';

test('Send Later presets cross year boundaries and never duplicate tomorrow', () => {
  const start = new Date(2026, 11, 31, 23, 15);
  assert.deepEqual(presets(start).map(p => p.at), ['2027-01-01T00:15', '2027-01-01T09:00', '2027-01-04T09:00']);
  assert.equal(presets(new Date(2026, 11, 20)).length, 2);
});
test('Send Later rejects normalized invalid dates, elapsed and out of range selections', () => {
  const now = new Date(2026, 0, 1, 8);
  for (const input of ['', '2026-02-30T09:00', localInput(now), '2025-12-31T20:00', '2030-02-01T09:00']) {
    assert.ok(validateTime(input, +now));
  }
  assert.equal(validateTime('2026-01-01T09:01', +now), '');
});
