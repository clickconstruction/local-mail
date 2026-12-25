// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// One side of the comparison: a labelled mail list beside a reading pane.

import React from 'react';

interface PaneFrameProps {
  label: string;
  caption: string;
  accent?: boolean;
  /** Controls at the right of the pane's title line. */
  extra?: React.ReactNode;
  list: React.ReactNode;
  reader: React.ReactNode;
}

export function PaneFrame({ label, caption, accent, extra, list, reader }: PaneFrameProps) {
  return (
    <section aria-label={label} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-background">
      <header className="flex shrink-0 items-center gap-2 border-b px-3 py-1.5">
        <span className={'rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ' +
          (accent ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground')}>{label}</span>
        <span className="min-w-0 truncate text-xs text-muted-foreground">{caption}</span>
        <span className="ml-auto flex shrink-0 items-center gap-2">{extra}</span>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[21rem_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col border-r">{list}</div>
        <div className="min-h-0 min-w-0">{reader}</div>
      </div>
    </section>
  );
}
