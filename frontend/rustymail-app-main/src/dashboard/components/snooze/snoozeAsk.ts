// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How the reader asks the mail list to snooze the open mail or bring it back. The
// list owns the picker and the rows, as it owns deleting (DELETE_OPEN_MAIL_EVENT).

import { SNOOZE_ON } from './snoozeFeature';
import { canSnoozeIn } from './snoozeState';

export const SNOOZE_MAIL_EVENT = 'localmail:snooze-mail';
export type SnoozeAsk = { uid: number; action: 'pick' | 'wake' };

export const askSnooze = (uid: number, action: SnoozeAsk['action']) =>
  window.dispatchEvent(new CustomEvent<SnoozeAsk>(SNOOZE_MAIL_EVENT, { detail: { uid, action } }));

/** Opens the picker for the open mail, or nothing where mail cannot be snoozed. */
export function snoozeToolFor(folder: string, uid: number): (() => void) | undefined {
  return SNOOZE_ON && canSnoozeIn(folder) ? () => askSnooze(uid, 'pick') : undefined;
}
