// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What snooze adds to a row of the mail list: when the mail is due back or came
// back, and the dot of a mail just returned. The row's own presses are on its strip
// of quick actions (emailList/quickActions).

import React from 'react';
import { Clock } from 'lucide-react';
import type { Email } from '../emailList/types';
import { snoozeOf, type RowSnooze } from './snoozeRows';
import { isAsleep, isFreshlyBack, type Snooze } from './snoozeState';
import { timeLabel, wakeGroup, wakeLabel } from './snoozeTimes';

const SNOOZE_COLOUR = 'text-amber-600 dark:text-amber-400';

/** In place of the unread dot on a mail that is back and not opened since. */
export function BackDot({ state }: { state: Snooze | undefined }) {
  if (!isFreshlyBack(state)) return null;
  return <span className="h-2 w-2 flex-shrink-0 rounded-full bg-amber-500" role="img" aria-label="Back from snooze" title="Back from snooze" />;
}

const NAMED_DAYS = ['Today', 'Tomorrow'];

/** Where a row has its date: when a snoozed mail is due back, or that a returned one is back. Other mail keeps its date. */
export function SnoozeWhen({ snooze, email, children }: { snooze: RowSnooze; email: Email; children: React.ReactNode }) {
  const state = snoozeOf(snooze, email);
  if (!state) return <>{children}</>;
  const wakeAt = new Date(state.wake_at);
  const wake = wakeLabel(wakeAt, snooze.now);
  if (isAsleep(state)) {
    // Under a Today or Tomorrow heading the day is already said.
    const underDay = snooze.grouped && NAMED_DAYS.includes(wakeGroup(wakeAt, snooze.now));
    return (
      <span className={`flex flex-shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium ${SNOOZE_COLOUR}`} title={`Back ${wake}`}>
        <Clock aria-hidden className="h-3 w-3" />{underDay ? timeLabel(wakeAt) : wake}
      </span>
    );
  }
  const title = `Back from snooze. It was put away until ${wake}.`;
  if (!isFreshlyBack(state)) {
    // Opened since it came back: its own date again, with a quiet clock.
    return <span className="flex flex-shrink-0 items-center gap-1" title={title}><Clock aria-hidden className="h-3 w-3 text-muted-foreground" />{children}</span>;
  }
  return (
    <span className={`flex flex-shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium ${SNOOZE_COLOUR}`} title={title}>
      <Clock aria-hidden className="h-3 w-3" />
      {state.returned_because === 'reply' ? 'Back early ' : 'Back '}{timeLabel(new Date(state.returned_at!))}
    </span>
  );
}

export function WakeHeading({ children }: { children: React.ReactNode }) {
  return (
    <div role="heading" aria-level={3} className="border-b bg-muted/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </div>
  );
}
