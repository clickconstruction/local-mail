// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the mail list's rows need to know about snooze, and the day headings of the Snoozed list.

import type React from 'react';
import type { Email } from '../emailList/types';
import type { Snooze } from './snoozeState';
import { wakeGroup } from './snoozeTimes';

export interface RowSnooze {
  /** The account's snoozes by Message-ID. */
  states: ReadonlyMap<string, Snooze>;
  /** The rows are the Snoozed list: grouped by day, soonest first. */
  grouped: boolean;
  now: Date;
  pick: (email: Email, event: React.MouseEvent) => void;
  wake: (email: Email, event: React.MouseEvent) => void;
}

export const snoozeOf = (snooze: RowSnooze | undefined, email: Email): Snooze | undefined =>
  (email.message_id && snooze?.states.get(email.message_id)) || undefined;

/** The day heading a row of the Snoozed list starts, or nothing when the row above shares it. */
export function wakeHeading(snooze: RowSnooze, email: Email, above: Email | undefined): string | null {
  const state = snoozeOf(snooze, email);
  if (!snooze.grouped || !state) return null;
  const group = wakeGroup(new Date(state.wake_at), snooze.now);
  const aboveState = above && snoozeOf(snooze, above);
  return aboveState && wakeGroup(new Date(aboveState.wake_at), snooze.now) === group ? null : group;
}
