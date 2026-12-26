// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The rows of the email list, each with its strip of quick actions.

import React from 'react';
import { Paperclip } from 'lucide-react';
import { formatDate, listDate, truncateText } from './format';
import { emailRowClassName } from './rowSelection';
import { NOT_IN_A_LIST, type Email, type EmailContext } from './types';
import type { Group, RowGroup, Section } from './inbox';
import { FocusGroup } from './InboxViews';
import { RowQuickActions, type RowQuickActionsHandlers } from './quickActions/RowQuickActions';
import { STRIP_HOST_CLASS_NAME, rowWithStripClassName } from './quickActions/stripLook';
import { collapseByKey } from '../senders/groupRows';
import { GroupRow, PriorityMark, type SenderRowsFeature } from '../senders/GroupRow';
import { BackDot, SnoozeWhen, WakeHeading } from '../snooze/SnoozeRowParts';
import { snoozeOf, wakeHeading, type RowSnooze } from '../snooze/snoozeRows';
import { canSnoozeIn, isAsleep, isFreshlyBack } from '../snooze/snoozeState';

// The preview line is cut to the row's width by CSS; this only keeps a long mail's
// whole text out of the page.
const PREVIEW_MAX_CHARS = 200;

interface EmailRowsProps {
  focus?: {
    sections: Section[];
    filtering: boolean;
    go: (group: Group, page: number) => void;
  };
  /** Sender controls, in the Inbox: grouped senders as one row, and the sender menu from every row. */
  senders?: SenderRowsFeature;
  filteredEmails: Email[];
  /** The grouped rows among `filteredEmails`. */
  groups?: RowGroup[];
  currentPage: number;
  pageSize: number;
  /** UID of the mail open in the reading pane; its row stays highlighted. */
  selectedUid?: number;
  onEmailSelect?: (context: EmailContext | undefined) => void;
  setSelectedEmail: (email: Email | null) => void;
  currentFolder: string;
  /** What a press on a row's strip of quick actions does. */
  quickActions: RowQuickActionsHandlers;
  /** Snooze on the rows, in a build that has it. */
  snooze?: RowSnooze;
}

export const EmailRows: React.FC<EmailRowsProps> = ({
  focus,
  senders,
  filteredEmails,
  groups,
  currentPage,
  pageSize,
  selectedUid,
  onEmailSelect,
  setSelectedEmail,
  currentFolder,
  quickActions,
  snooze,
}) => {
  const renderRow = (email: Email, emails: Email[]) => {
    const arrayIndex = emails.indexOf(email);
    const offset = (currentPage - 1) * pageSize;
    // The Inbox is listed in rows, so a mail's place on the page is not its place in the folder.
    const emailIndex = focus || senders ? NOT_IN_A_LIST : offset + arrayIndex;
    const isSelected = email.uid === selectedUid;
    const state = snooze && snoozeOf(snooze, email);
    const heading = snooze ? wakeHeading(snooze, email, emails[arrayIndex - 1]) : null;
    const date = (
      <span className="flex-shrink-0 whitespace-nowrap text-xs text-muted-foreground" title={formatDate(email.date, email.internal_date)}>
        {listDate(email.date, email.internal_date)}
      </span>
    );
    return (
    <React.Fragment key={email.id}>
    {heading && <WakeHeading>{heading}</WakeHeading>}
    {/* One click shows the mail in the reading pane; a double click opens its preview. */}
    <div
      className={`${emailRowClassName(isSelected)} ${rowWithStripClassName(isSelected)}`}
      aria-current={isSelected ? 'true' : undefined}
      onClick={() => onEmailSelect?.({ uid: email.uid, message_id: email.message_id, index: emailIndex })}
      onDoubleClick={() => setSelectedEmail(email)}
    >
      {/* Line 1: who and when. The sender gives way to the date, which never wraps. */}
      <div className="flex items-center gap-2">
        {isFreshlyBack(state) ? <BackDot state={state} /> : email.flags.includes('Seen') ? null : (
          <span className="h-2 w-2 rounded-full bg-primary flex-shrink-0" role="img" aria-label="Unread" title="Unread" />
        )}
        <span className="min-w-0 truncate text-sm font-semibold">
          {(currentFolder === 'INBOX.Sent' || currentFolder === 'INBOX.Outbox' || currentFolder === 'INBOX.Drafts')
            ? (email.to_addresses && email.to_addresses.length > 0
                ? email.to_addresses.join(', ')
                : 'No recipients')
            : (email.from_name || email.from_address || 'Unknown sender')}
        </span>
        {senders?.isPriority(email) && <PriorityMark />}
        <span className="ml-auto flex flex-shrink-0 items-center">
          {snooze ? <SnoozeWhen snooze={snooze} email={email}>{date}</SnoozeWhen> : date}
        </span>
      </div>
      {/* Lines 2 and 3, with the strip of quick actions lying over their end while the mouse is
          over the row or the keyboard is on the strip. */}
      <div className={STRIP_HOST_CLASS_NAME}>
        <div className="flex items-center gap-1 h-5">
          {email.has_attachments && (
            <Paperclip className="h-3 w-3 text-muted-foreground flex-shrink-0" />
          )}
          <span className="flex-1 min-w-0 truncate text-sm">{email.subject || '(No subject)'}</span>
        </div>
        {/* One line of the mail's text, cut off with an ellipsis. */}
        {email.body_text && (
          <div className="truncate text-xs text-muted-foreground">
            {truncateText(email.body_text, PREVIEW_MAX_CHARS)}
          </div>
        )}
        <RowQuickActions email={email} isSelected={isSelected} {...quickActions}
          snooze={snooze && canSnoozeIn(currentFolder) ? { isAsleep: isAsleep(state) } : undefined}
          senderMenu={senders && (host => senders.menu(email, host))} />
      </div>
    </div>
    </React.Fragment>
    );
  };

  // Each mail keeps its place in the page, so a mail inside a group still knows its index.
  const renderRows = (emails: Email[], rowGroups: RowGroup[] = []) => !senders ? emails.map(email => renderRow(email, emails)) : collapseByKey(emails, rowGroups).map(item =>
    item.kind === 'mail' ? renderRow(item.email, emails) : (
      <GroupRow key={item.group.key} group={item.group} menu={senders.menu(item.group.emails[0])}
        priority={item.group.emails.every(senders.isPriority)}
        startOpen={item.group.emails.some(email => email.uid === selectedUid)}
        openInSearch={senders.openInSearch && (() => senders.openInSearch?.(item.group))}>
        {item.group.emails.map(email => renderRow(email, emails))}
      </GroupRow>
    ));

  return (
    <div className="flex-1 overflow-y-auto min-h-0">
      {focus ? focus.sections.map(section => (
        <FocusGroup key={section.group + String(focus.filtering)} section={section} filtering={focus.filtering}
          go={page => focus.go(section.group, page)}>
          {renderRows(section.emails, section.groups)}
        </FocusGroup>
      )) : renderRows(filteredEmails, groups)}
    </div>
  );
};
