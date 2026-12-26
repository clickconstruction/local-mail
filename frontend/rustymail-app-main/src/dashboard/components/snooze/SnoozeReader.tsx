// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Snooze in the reading pane: the line that says an open mail is snoozed or back,
// with the presses to change that. The picker itself belongs to the mail list.

import React from 'react';
import { Clock } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import { backTitle, canSnoozeIn, isAsleep } from './snoozeState';
import { timeLabel, wakeLabel } from './snoozeTimes';
import { askSnooze } from './snoozeAsk';
import { useSnoozes } from './useSnoozes';

interface Props {
  accountId: string | undefined;
  folder: string;
  uid: number;
  messageId: string | null;
}

const PRESS = 'rounded px-1.5 py-0.5 font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export const SnoozeBanner: React.FC<Props> = ({ accountId, folder, uid, messageId }) => {
  const { data } = useSnoozes(accountId);
  const now = new Date(useNow());
  const state = messageId && canSnoozeIn(folder) ? data?.snoozes.find((snooze) => snooze.message_id === messageId) : undefined;
  if (!state) return null;
  const asleep = isAsleep(state);
  return (
    <div role="status" data-testid="snooze-banner"
      className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 border-b bg-amber-500/10 px-4 py-1.5 text-sm text-amber-800 dark:text-amber-300">
      <Clock aria-hidden className="h-4 w-4 shrink-0" />
      <span className="min-w-0">
        {asleep ? `Snoozed until ${wakeLabel(new Date(state.wake_at), now)}`
          : `${backTitle(state)} · ${timeLabel(new Date(state.returned_at ?? state.wake_at))}`}
      </span>
      <span className="ml-auto flex shrink-0 items-center">
        <button type="button" className={PRESS} onClick={() => askSnooze(uid, 'pick')} title="Snooze (S)">{asleep ? 'Change' : 'Snooze again'}</button>
        {asleep && <button type="button" className={PRESS} onClick={() => askSnooze(uid, 'wake')}>Back to Inbox now</button>}
      </span>
    </div>
  );
};
