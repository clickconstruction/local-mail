// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The sender menu: who this is, two things to do with them, and how their mail is
// shown. One component for every place it opens from, so the places cannot disagree.

import React from 'react';
import { Copy, PenSquare, RotateCcw, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Group } from '../emailList/inbox';
import { isAdjusted, resetSender } from './senderPrefs';
import { SenderSettings, type SenderSettingsProps } from './SenderSettings';

export interface SenderPopoverProps extends Omit<SenderSettingsProps, 'name' | 'automatic'> {
  name: string | null;
  /** The section Local Mail chose for the mail the menu was opened from. Absent while it is being read. */
  automatic?: Group;
  /** One line about the mail exchanged with them, e.g. Search's person summary. */
  summary?: React.ReactNode;
  compose: () => void;
  /** Absent where there is no Search screen to show their mail. */
  search?: () => void;
  copied?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'end';
  /** The button that opens the menu. */
  children: React.ReactNode;
}

const ACTION = 'inline-flex items-center justify-center gap-1.5 rounded-md border px-2 py-1 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// A click or key inside the menu belongs to the menu: React hands events through a
// portal to the row that holds the menu's button, which would open or delete its mail.
const stop = (event: React.SyntheticEvent) => event.stopPropagation();

export function SenderPopover({ name, automatic, summary, compose, search, copied, open, onOpenChange, align = 'start', children, ...settings }: SenderPopoverProps) {
  const { address, store, change } = settings;
  const shownName = name?.trim() || address;
  const adjusted = isAdjusted(store, address);
  const copy = () => { void navigator.clipboard?.writeText(address); copied?.(); };
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-80 p-0" aria-label={'Sender: ' + shownName}
        onClick={stop} onDoubleClick={stop} onKeyDown={stop}>
        <div className="flex items-center gap-3 p-3">
          <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold uppercase text-accent-foreground">
            {shownName[0]}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{shownName}</p>
            <button type="button" onClick={copy} title="Copy address"
              className="flex max-w-full items-center gap-1.5 rounded text-xs text-accent-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="truncate">{address}</span><Copy className="h-3 w-3 shrink-0" aria-hidden />
            </button>
            {summary && <p className="truncate text-xs text-muted-foreground empty:hidden">{summary}</p>}
          </div>
        </div>
        <div className="grid auto-cols-fr grid-flow-col gap-2 border-b px-3 pb-3">
          <button type="button" className={ACTION} onClick={compose}><PenSquare className="h-3.5 w-3.5" aria-hidden />New mail</button>
          {search && <button type="button" className={ACTION} onClick={search}><Search className="h-3.5 w-3.5" aria-hidden />Their mail</button>}
        </div>
        {automatic ? <SenderSettings {...settings} automatic={automatic} name={shownName} />
          : <p className="px-3 py-3 text-sm text-muted-foreground">Reading how their mail is sorted…</p>}
        <div className="flex items-center gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
          <span>This account only. No mail moves.</span>
          {adjusted && (
            <button type="button" onClick={() => change(resetSender(store, address), shownName + ' is back to automatic')}
              className="ml-auto inline-flex items-center gap-1 rounded text-accent-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <RotateCcw className="h-3 w-3" aria-hidden />Reset
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
