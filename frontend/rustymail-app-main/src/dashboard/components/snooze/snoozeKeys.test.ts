// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from 'node:assert/strict';
import test from 'node:test';
import { listSnoozeKey, pickerKey } from './snoozeKeys.ts';

test('S opens the picker and Shift+S goes to the Snoozed list', () => {
  assert.equal(listSnoozeKey({ key: 's' }), 'pick');
  assert.equal(listSnoozeKey({ key: 'S', shiftKey: true }), 'view');
  assert.equal(listSnoozeKey({ key: 'a' }), null);
});

test('S with Command, Control or Option, or held down, is not snooze', () => {
  assert.equal(listSnoozeKey({ key: 's', metaKey: true }), null);
  assert.equal(listSnoozeKey({ key: 's', ctrlKey: true }), null);
  assert.equal(listSnoozeKey({ key: 's', altKey: true }), null);
  assert.equal(listSnoozeKey({ key: 's', repeat: true }), null);
});

test('an S typed into a field is typing', () => {
  assert.equal(listSnoozeKey({ key: 's' }, { tagName: 'INPUT' }), null);
  assert.equal(listSnoozeKey({ key: 's' }, { tagName: 'textarea' }), null);
  assert.equal(listSnoozeKey({ key: 's' }, { tagName: 'DIV', isContentEditable: true }), null);
  assert.equal(listSnoozeKey({ key: 's' }, { tagName: 'DIV' }), 'pick');
});

test('on the picker list, S and Escape close, arrows move and Enter chooses', () => {
  assert.deepEqual(pickerKey({ key: 's' }, false), { do: 'close' });
  assert.deepEqual(pickerKey({ key: 'Escape' }, false), { do: 'close' });
  assert.deepEqual(pickerKey({ key: 'ArrowDown' }, false), { do: 'move', by: 1 });
  assert.deepEqual(pickerKey({ key: 'ArrowUp' }, false), { do: 'move', by: -1 });
  assert.deepEqual(pickerKey({ key: 'Enter' }, false), { do: 'choose' });
});

test('on the picker list, a number picks a row and a letter starts typing', () => {
  assert.deepEqual(pickerKey({ key: '3' }, false), { do: 'quick', key: 3 });
  assert.deepEqual(pickerKey({ key: '0' }, false), { do: 'quick', key: 0 });
  assert.deepEqual(pickerKey({ key: 'f' }, false), { do: 'type', text: 'f' });
  assert.deepEqual(pickerKey({ key: 'Tab' }, false), { do: 'field' });
  assert.equal(pickerKey({ key: ' ' }, false), null);
  assert.equal(pickerKey({ key: 'f', metaKey: true }, false), null);
});

test('in the picker field every key is typing, except the keys that leave it', () => {
  assert.equal(pickerKey({ key: 's' }, true), null);
  assert.equal(pickerKey({ key: '3' }, true), null);
  assert.deepEqual(pickerKey({ key: 'Enter' }, true), { do: 'choose' });
  assert.deepEqual(pickerKey({ key: 'Escape' }, true), { do: 'close' });
  assert.deepEqual(pickerKey({ key: 'ArrowDown' }, true), { do: 'move', by: 1 });
});
