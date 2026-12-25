// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for the Search screen narrowed to one person or domain. The real
// screen (search/SearchScreen.tsx) asks the server, which the spike does not have.

import React from 'react';
import { format } from 'date-fns';
import { X } from 'lucide-react';
import { listDate } from '../components/emailList/format';
import type { Email } from '../components/emailList/types';

// The same day format as the real person summary (search/PersonHeader.tsx).
const day = (date: string) => format(new Date(date), 'MMM d, yyyy');

export interface SpikeSearchState { title: string; from: string; results: Email[] }

export function SpikeSearch({ search, close, open }: { search: SpikeSearchState; close: () => void; open: (uid: number) => void }) {
  const { title, from, results } = search;
  const dates = results.map(email => email.date ?? '').sort();
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="spike-search">
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <span className="text-sm font-semibold">Search</span>
        <span className="min-w-0 truncate rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground">From: {from}</span>
        <button type="button" onClick={close} aria-label="Close search" className="ml-auto rounded p-1 hover:bg-muted"><X className="h-4 w-4" /></button>
      </div>
      <p className="shrink-0 border-b border-dashed px-3 py-1 text-[11px] text-muted-foreground">
        Stand-in: the real feature opens the Search screen with this filter set.
      </p>
      <div className="shrink-0 border-b bg-muted/30 px-3 py-2.5 text-sm">
        <div className="font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">
          {results.length} from them{dates.length > 0 && ` · ${day(dates[0])} to ${day(dates[dates.length - 1])}`}
        </div>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {results.map(email => (
          <li key={email.uid}>
            <button type="button" onClick={() => open(email.uid)} className="block w-full border-b px-3 py-1.5 text-left hover:bg-muted">
              <span className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{email.subject}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{listDate(email.date, email.internal_date)}</span>
              </span>
              <span className="block truncate text-xs text-muted-foreground">{email.body_text}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
