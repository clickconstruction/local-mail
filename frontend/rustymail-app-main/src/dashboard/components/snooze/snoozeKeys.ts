// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Which key presses mean what for snooze: on the mail list, and inside the picker.

import type { KeyPress, KeyTarget } from '../emailList/removal';

const TYPING_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];
export const SNOOZE_KEY = 's';
// The row that brings a snoozed mail back now answers to this number.
export const WAKE_NOW_KEY = 0;

function isTyping(target?: KeyTarget | null): boolean {
  return !!target && (!!target.isContentEditable || TYPING_TAGS.includes((target.tagName ?? '').toUpperCase()));
}

/**
 * On the mail list: S opens the picker for the open mail and Shift+S goes to the
 * Snoozed list and back. A press with Command, Control or Option belongs to another
 * shortcut, a held key must not repeat, and a press inside a field is typing.
 */
export function listSnoozeKey(press: KeyPress, target?: KeyTarget | null): 'pick' | 'view' | null {
  if (press.key.toLowerCase() !== SNOOZE_KEY) return null;
  if (press.metaKey || press.ctrlKey || press.altKey || press.repeat || isTyping(target)) return null;
  return press.shiftKey ? 'view' : 'pick';
}

export type PickerAction =
  | { do: 'close' }
  | { do: 'move'; by: 1 | -1 }
  | { do: 'choose' }
  | { do: 'field' }
  | { do: 'quick'; key: number }
  | { do: 'type'; text: string };

/**
 * Inside the picker. The list has the keys first, so S closes what S opened and a
 * number picks a row at once; Tab or a letter moves to the field, where every key
 * is typing and only the keys that leave it mean anything here. Nothing (null)
 * leaves the press to the field.
 */
export function pickerKey(press: KeyPress, inField: boolean): PickerAction | null {
  if (press.key === 'Escape') return { do: 'close' };
  if (press.key === 'ArrowDown') return { do: 'move', by: 1 };
  if (press.key === 'ArrowUp') return { do: 'move', by: -1 };
  if (press.key === 'Enter') return { do: 'choose' };
  if (press.key === 'Tab') return { do: 'field' };
  if (inField || press.metaKey || press.ctrlKey || press.altKey) return null;
  if (press.key.toLowerCase() === SNOOZE_KEY) return { do: 'close' };
  if (/^\d$/.test(press.key)) return { do: 'quick', key: Number(press.key) };
  if (press.key.length === 1 && press.key !== ' ') return { do: 'type', text: press.key };
  return null;
}
