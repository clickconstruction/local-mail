// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The ways into the Snoozed list: its row under the Inbox in the folder tree, and
// the chip beside the Inbox's Classic and Focus switch for when the folders are hidden.

import React from 'react';
import { Clock, Inbox } from 'lucide-react';
import { useAccount } from '@/contexts/AccountContext';
import { SNOOZE_ON } from './snoozeFeature';
import { SNOOZED_LABEL, SNOOZED_VIEW, isSnoozedView } from './snoozeState';
import { useSnoozes } from './useSnoozes';

const SNOOZE_COLOUR = 'text-amber-600 dark:text-amber-400';

interface Props {
  currentFolder: string;
  setCurrentFolder: (folder: string) => void;
}

/** Under the Inbox in the folder tree: a list of this computer's, not a folder on the mail server. */
export const SnoozedFolderRow: React.FC<Props & { indentRem: number }> = ({ currentFolder, setCurrentFolder, indentRem }) => {
  const { currentAccount } = useAccount();
  const { data } = useSnoozes(currentAccount?.id);
  if (!SNOOZE_ON) return null;
  const isCurrent = isSnoozedView(currentFolder);
  const count = data?.count ?? 0;
  return (
    <div className={`flex items-center pr-2 ${isCurrent ? 'bg-primary/10 font-medium' : 'hover:bg-muted/50'}`} style={{ paddingLeft: `${indentRem}rem` }}>
      <span className="w-[1.125rem]" />
      <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left" aria-current={isCurrent ? 'page' : undefined}
        title="Mail put away until later. It comes back to the Inbox on its own. (Shift+S)" onClick={() => setCurrentFolder(SNOOZED_VIEW)} data-testid="snoozed-folder">
        <Clock className={`h-3.5 w-3.5 shrink-0 ${count ? SNOOZE_COLOUR : 'text-muted-foreground'}`} />
        <span className="truncate">{SNOOZED_LABEL}</span>
        {count > 0 && <span className={`ml-auto pl-1 text-xs tabular-nums ${SNOOZE_COLOUR}`}>{count}</span>}
      </button>
    </div>
  );
};

/** Beside the Inbox's view switch: how much is snoozed, and one press to see it. Nothing when nothing is. */
export const SnoozedChip: React.FC<{ count: number; open: () => void }> = ({ count, open }) => {
  if (count === 0) return null;
  return (
    <button type="button" onClick={open} title={`${count} snoozed. Show them (Shift+S)`} aria-label={`${count} snoozed. Show them`}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium tabular-nums hover:bg-amber-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${SNOOZE_COLOUR}`}>
      <Clock aria-hidden className="h-3.5 w-3.5" />{count}
    </button>
  );
};

/** At the top of the Snoozed list, where the Inbox has its view switch: what this list is and the way back. */
export const SnoozedBar: React.FC<{ backToInbox: () => void }> = ({ backToInbox }) => (
  <div className="flex items-center gap-2 border-b px-3 py-2 text-sm">
    <Clock aria-hidden className={`h-4 w-4 shrink-0 ${SNOOZE_COLOUR}`} />
    <span className="min-w-0 truncate text-xs text-muted-foreground">Soonest first. Each comes back to the Inbox on its own.</span>
    <button type="button" onClick={backToInbox} title="Back to the Inbox (Shift+S)"
      className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-medium hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Inbox aria-hidden className="h-3.5 w-3.5" />Inbox
    </button>
  </div>
);
