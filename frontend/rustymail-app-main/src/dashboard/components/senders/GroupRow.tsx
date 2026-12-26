// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// One row for all the mail of a grouped sender or domain. It has the three lines of
// an ordinary row: who and when, the newest subject, and the subjects after it.
// A press opens the newest mails under it; the rest are in Search.

import React, { useState } from 'react';
import { ChevronRight, Zap } from 'lucide-react';
import { listDate } from '../emailList/format';
import { emailRowClassName, ROW_BUTTONS_CLASS_NAME } from '../emailList/rowSelection';
import type { RowSenderMenuHost } from '../emailList/quickActions/RowQuickActions';
import type { Email } from '../emailList/types';
import { GROUP_PREVIEW_SUBJECTS } from './senderConfig';
import { isUnread, type SenderGroup } from './groupRows';

/** What the mail list needs to show grouped senders and open the sender menu from a row. */
export interface SenderRowsFeature {
  /** The sender menu for a mail's sender: with its own button, or opened by the `host` that asks for it. */
  menu: (email: Email, host?: RowSenderMenuHost) => React.ReactNode;
  isPriority: (email: Email) => boolean;
  /** Shows all of a group's mail. Absent where there is no Search screen. */
  openInSearch?: (group: SenderGroup) => void;
}

export const PriorityMark = () => (
  <Zap className="h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-500" role="img" aria-label="Priority sender" />
);

const Dot = () => <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-primary align-middle" role="img" aria-label="Unread" />;
const subjectOf = (email: Email) => email.subject || '(No subject)';

interface GroupRowProps {
  group: SenderGroup;
  startOpen: boolean;
  priority: boolean;
  menu: React.ReactNode;
  /** Shows the mail the list does not: asked for when the group has more than its listed mails. */
  openInSearch?: () => void;
  /** The rows of the group's listed mails, shown while it is open. */
  children: React.ReactNode;
}

export function GroupRow({ group, startOpen, priority, menu, openInSearch, children }: GroupRowProps) {
  const [open, setOpen] = useState(startOpen);
  const [newest, ...rest] = group.emails;
  const next = rest.slice(0, GROUP_PREVIEW_SUBJECTS);
  const unnamed = group.count - 1 - next.length;
  const onKey = (event: React.KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') setOpen(!open);
    else if (event.key === 'ArrowRight') setOpen(true);
    else if (event.key === 'ArrowLeft') setOpen(false);
    else return;
    event.preventDefault();
  };
  return (
    <div data-sender-group={group.key}>
      <div role="button" tabIndex={0} aria-expanded={open} onClick={() => setOpen(!open)} onKeyDown={onKey}
        aria-label={`${group.label}, ${group.count} mails, ${group.unread} unread`}
        className={emailRowClassName(false) + ' focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'}>
        <div className="flex items-center gap-2">
          <ChevronRight aria-hidden className={'-ml-1 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ' + (open ? 'rotate-90' : '')} />
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="truncate text-sm font-semibold">{group.label}</span>
            {priority && <PriorityMark />}
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{group.count.toLocaleString()}</span>
          </span>
          {group.unread > 0 && (
            // The number alone, so a narrow list keeps room for the name; the row's label says the rest.
            <span title={`${group.unread.toLocaleString()} unread`}
              className="shrink-0 rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
              {group.unread.toLocaleString()}
            </span>
          )}
          <span className="flex-shrink-0 whitespace-nowrap text-xs text-muted-foreground">{listDate(newest.date, newest.internal_date)}</span>
        </div>
        <div className="relative flex h-5 items-center gap-1">
          <span className="min-w-0 flex-1 truncate text-sm">{isUnread(newest) && <Dot />}{subjectOf(newest)}</span>
          <span className={ROW_BUTTONS_CLASS_NAME}>{menu}</span>
        </div>
        {next.length > 0 && (
          <div className="truncate text-xs text-muted-foreground">
            {next.map((email, index) => (
              <React.Fragment key={email.id}>{index > 0 && ' · '}{isUnread(email) && <Dot />}{subjectOf(email)}</React.Fragment>
            ))}
            {unnamed > 0 && ` · and ${unnamed.toLocaleString()} more`}
          </div>
        )}
      </div>
      {open && (
        <div className="border-b border-l-4 border-l-muted bg-muted/20">
          {children}
          {openInSearch && group.count > group.emails.length && (
            <button type="button" onClick={openInSearch}
              className="block w-full px-3 py-1.5 text-left text-xs text-accent-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
              All mail from {group.label} in Search
            </button>
          )}
        </div>
      )}
    </div>
  );
}
