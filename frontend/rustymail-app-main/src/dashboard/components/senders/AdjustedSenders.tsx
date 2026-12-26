// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Every sender the owner has adjusted, in one place, each with a way back to automatic.

import React from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { adjustedIn, groupedDomainFor, resetSender, type SenderPrefStore } from './senderPrefs';
import { describePrefs } from './senderWords';

interface AdjustedSendersProps {
  store: SenderPrefStore;
  change: (next: SenderPrefStore, said: string) => void;
}

const RESET = 'inline-flex shrink-0 items-center gap-1 rounded text-xs text-accent-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function AdjustedSenders({ store, change }: AdjustedSendersProps) {
  // A grouped domain with no adjusted sender of its own still needs a way back.
  const { addresses, loneDomains } = adjustedIn(store);
  const count = addresses.length + loneDomains.length;
  const ungroup = (domain: string) => change(
    { ...store, grouped_domains: store.grouped_domains.filter(grouped => grouped !== domain) }, domain + ' is one row per mail again');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" title="Senders you have adjusted" aria-label={`${count} senders adjusted`}
          className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <SlidersHorizontal className="h-3 w-3" aria-hidden />{count.toLocaleString()}
          {/* The word shows where the Inbox's switch leaves room for it. */}
          <span className="hidden [@container(min-width:21rem)]:inline">adjusted</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <p className="border-b px-3 py-2 text-sm font-semibold">Senders you have adjusted</p>
        <ul className="max-h-72 overflow-y-auto">
          {addresses.map(address => (
            <li key={address} className="flex items-center gap-2 border-b px-3 py-1.5 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{address}</span>
                <span className="block truncate text-xs text-muted-foreground">{describePrefs(store.senders[address], groupedDomainFor(store, address))}</span>
              </span>
              <button type="button" className={RESET} onClick={() => change(resetSender(store, address), address + ' is back to automatic')}>
                <RotateCcw className="h-3 w-3" aria-hidden />Reset
              </button>
            </li>
          ))}
          {loneDomains.map(domain => (
            <li key={domain} className="flex items-center gap-2 border-b px-3 py-1.5 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{domain}</span>
                <span className="block text-xs text-muted-foreground">one row for the whole domain</span>
              </span>
              <button type="button" className={RESET} onClick={() => ungroup(domain)}><RotateCcw className="h-3 w-3" aria-hidden />Reset</button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
