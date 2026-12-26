// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
import React, { useState } from 'react';
import { Bell, ChevronDown, ChevronLeft, ChevronRight, Clock3, Layers, Newspaper, Users } from 'lucide-react';
import type { InboxView, Section } from './inbox';

const labels = { people: 'People', notifications: 'Notifications', newsletters: 'Newsletters' };
const icons = { people: Users, notifications: Bell, newsletters: Newspaper };
const accents = { people: 'text-primary', notifications: 'text-sky-600 dark:text-sky-400', newsletters: 'text-amber-700 dark:text-amber-400' };

interface InboxSwitchProps {
  view: InboxView;
  choose: (view: InboxView) => void;
  /** Something of the Inbox's own at the end of the line. */
  extra?: React.ReactNode;
  /** The senders the owner adjusted, when there are any. They take the caption's room in a narrow list. */
  adjusted?: React.ReactNode;
}

export function InboxSwitch({ view, choose, extra, adjusted }: InboxSwitchProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b px-3 py-2 [container-type:inline-size]" role="group" aria-label="Inbox view">
      <div className="flex shrink-0 gap-0.5 rounded-lg bg-muted p-1">
        {(['classic', 'focus'] as const).map(mode => {
          const Icon = mode === 'classic' ? Clock3 : Layers;
          return (
            <button type="button" key={mode} aria-pressed={mode === view} onClick={() => choose(mode)}
              title={mode === 'classic' ? 'All inbox mail, newest first' : 'Group mail on this Mac without moving messages'}
              className={'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring ' +
                (mode === view ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              <Icon aria-hidden className="h-4 w-4" />{mode === 'classic' ? 'Classic' : 'Focus'}
            </button>
          );
        })}
      </div>
      <span className="ml-auto flex items-center gap-2">
        {/* The caption shows where there is room for it: later when the adjusted senders share the line. */}
        <span className={'hidden whitespace-nowrap text-xs text-muted-foreground ' +
          (adjusted ? '[@container(min-width:27rem)]:inline' : '[@container(min-width:19rem)]:inline')}>
          {view === 'classic' ? 'Newest first' : 'People first'}
        </span>
        {adjusted}
        {extra}
      </span>
    </div>
  );
}

interface FocusGroupProps {
  section: Section;
  filtering: boolean;
  go: (page: number) => void;
  children: React.ReactNode;
}

export function FocusGroup({ section, filtering, go, children }: FocusGroupProps) {
  const { group, page, page_count, count, emails } = section;
  const [open, setOpen] = useState(group === 'people' || filtering);
  const Icon = icons[group];
  const title = labels[group];
  const latest = emails[0];
  return (
    <section aria-label={title} className="border-b last:border-b-0">
      <div className="flex items-center bg-muted/40">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} disabled={!count}
          className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left hover:bg-muted focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-ring">
          <Icon className={'h-4 w-4 shrink-0 ' + accents[group]} aria-hidden />
          <span className="text-sm font-semibold">{title}</span>
          <span className="rounded-full bg-muted px-2 text-xs tabular-nums text-muted-foreground">{count.toLocaleString()}</span>
          <ChevronDown aria-hidden className={'ml-auto h-4 w-4 shrink-0 text-muted-foreground ' + (!count ? 'invisible' : open ? '' : '-rotate-90')} />
        </button>
        {open && page_count > 1 && (
          <div className="mr-1 flex items-center text-xs tabular-nums text-muted-foreground">
            <button className="rounded p-1 hover:bg-muted disabled:opacity-30" disabled={page <= 1} onClick={() => go(page - 1)} aria-label={'Newer ' + title}><ChevronLeft className="h-4 w-4" /></button>
            {page}/{page_count}
            <button className="rounded p-1 hover:bg-muted disabled:opacity-30" disabled={page >= page_count} onClick={() => go(page + 1)} aria-label={'Older ' + title}><ChevronRight className="h-4 w-4" /></button>
          </div>
        )}
      </div>
      {open ? children : latest && (
        <button type="button" onClick={() => setOpen(true)} className="block w-full truncate px-3 pb-2 pt-1 text-left text-xs text-muted-foreground hover:text-foreground">
          <span className="font-medium text-foreground">{latest.from_name || latest.from_address}</span> · {latest.subject || '(No subject)'}
        </button>
      )}
    </section>
  );
}
