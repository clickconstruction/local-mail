// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The strip of one-press actions on a mail row: Reply, Task, Snooze, Move, Delete and a More
// menu that lists every action with its key and, in the Inbox, opens the sender's settings.
// Pointing at a button writes its name and key beside the strip, inside the row, so nothing
// pops up over other mail.

import React, { useRef, useState } from 'react';
import { Clock, Ellipsis, FolderOpen, Forward, Hourglass, ListChecks, Reply, SlidersHorizontal, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { Email } from '../types';
import { keyCapFor, rowActionGroupsFor, stripActionsFor, type RowAction, type RowActionSpec, type RowSnoozeState } from './rowActions';
import { STRIP_ANCHOR_CLASS_NAME, STRIP_BUTTON_CLASS_NAME, STRIP_DELETE_BUTTON_CLASS_NAME, STRIP_REVEAL_CLASS_NAME, STRIP_ROOMY_ONLY_CLASS_NAME, stripSurface } from './stripLook';

// Local Mail's own icons: Tasks and Waiting are the rail's, Move and Delete the row's, the clock snooze's.
const ICONS: Record<RowAction, LucideIcon> = {
  reply: Reply,
  forward: Forward,
  task: ListChecks,
  waiting: Hourglass,
  snooze: Clock,
  wake: Undo2,
  move: FolderOpen,
  trash: Trash2,
};

const MORE_LABEL = 'More actions';
const SENDER_SETTINGS_LABEL = 'Sender settings';

/** What the strip gives the sender's menu: whether it is open, and the place in the row it hangs from. */
export interface RowSenderMenuHost {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchor: React.ReactElement;
}

export type PointedBy = 'pointer' | 'keyboard';

export interface RowQuickActionsHandlers {
  /** Carry out an action on a mail. `anchor` is the strip's place in the row, for a list that opens under it. */
  onAction: (action: RowAction, email: Email, anchor: HTMLElement | null) => void;
  /** The row whose strip the pointer, or the keyboard, is on; null when that one has left. */
  onPointed: (uid: number | null, by: PointedBy) => void;
}

interface RowQuickActionsProps extends RowQuickActionsHandlers {
  email: Email;
  isSelected: boolean;
  /** In the Inbox: draws the sender's settings menu, which the More menu opens. */
  senderMenu?: (host: RowSenderMenuHost) => React.ReactNode;
  /** Where mail can be snoozed: whether this one is put away. */
  snooze?: RowSnoozeState;
}

const KeyCap: React.FC<{ children: string }> = ({ children }) => (
  <kbd className="min-w-4 rounded border border-border bg-background/60 px-1 text-center font-sans text-[11px] leading-4 text-muted-foreground">{children}</kbd>
);

export const RowQuickActions: React.FC<RowQuickActionsProps> = ({ email, isSelected, senderMenu, snooze, onAction, onPointed }) => {
  // The sender's menu opens once the More menu that asked for it has closed, so the two
  // never fight over the keyboard.
  const [isSenderMenuOpen, setSenderMenuOpen] = useState(false);
  const senderMenuAsked = useRef(false);
  const openSenderMenuIfAsked = (event: Event) => {
    if (!senderMenuAsked.current) return;
    senderMenuAsked.current = false;
    // The keyboard goes to the sender's menu, not back to the More button.
    event.preventDefault();
    setSenderMenuOpen(true);
  };
  // The button the pointer or the keyboard is on: its name and key show beside the strip.
  const [hinted, setHinted] = useState<{ label: string; keyCap?: string } | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const surface = stripSurface(isSelected);
  const act = (action: RowAction) => onAction(action, email, anchor.current);
  const hintFor = (label: string, keyCap?: string) => ({
    onMouseEnter: () => setHinted({ label, keyCap }),
    onMouseLeave: () => setHinted(null),
    onFocus: () => setHinted({ label, keyCap }),
    onBlur: () => setHinted(null),
  });

  const stripButton = (spec: RowActionSpec) => {
    const Icon = ICONS[spec.action];
    const { label } = spec;
    const keyCap = keyCapFor(spec.action);
    const isDelete = spec.action === 'trash';
    return (
      <React.Fragment key={spec.action}>
        {isDelete && <span aria-hidden className={`${STRIP_ROOMY_ONLY_CLASS_NAME} mx-0.5 h-3.5 w-px bg-foreground/20`} />}
        <button type="button" aria-label={label} aria-keyshortcuts={keyCap} onClick={() => act(spec.action)} {...hintFor(label, keyCap)}
          className={isDelete ? `inline-flex ${STRIP_DELETE_BUTTON_CLASS_NAME}` : `${STRIP_ROOMY_ONLY_CLASS_NAME} ${STRIP_BUTTON_CLASS_NAME}`}>
          <Icon aria-hidden className="h-4 w-4" />
        </button>
      </React.Fragment>
    );
  };

  return (
    // A press on the strip is not a press on the row: it neither opens nor previews the mail.
    <span ref={anchor} data-quick-actions-uid={email.uid} className={STRIP_ANCHOR_CLASS_NAME} onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
      <span className={STRIP_REVEAL_CLASS_NAME}>
        <span aria-hidden className={`w-9 ${surface.fade}`} />
        <span role="toolbar" aria-label="Quick actions"
          className={`flex items-center gap-0.5 whitespace-nowrap pl-1 pr-1 ${surface.fill}`}
          onMouseEnter={() => onPointed(email.uid, 'pointer')} onMouseLeave={() => onPointed(null, 'pointer')}
          onFocus={() => onPointed(email.uid, 'keyboard')} onBlur={() => onPointed(null, 'keyboard')}>
          {hinted && (
            <span aria-hidden className="mr-1 flex items-center gap-1.5 text-xs font-medium text-foreground">
              {hinted.label}
              {hinted.keyCap && <KeyCap>{hinted.keyCap}</KeyCap>}
            </span>
          )}
          {stripActionsFor(snooze).map(stripButton)}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={MORE_LABEL} {...hintFor(MORE_LABEL)} className={`inline-flex ${STRIP_BUTTON_CLASS_NAME}`}>
                <Ellipsis aria-hidden className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60" onCloseAutoFocus={openSenderMenuIfAsked}>
              {rowActionGroupsFor(snooze).map((group, index) => (
                <React.Fragment key={group[0].action}>
                  {index > 0 && <DropdownMenuSeparator />}
                  {group.map((spec) => {
                    const Icon = ICONS[spec.action];
                    return (
                      <DropdownMenuItem key={spec.action} onSelect={() => act(spec.action)}>
                        <Icon aria-hidden className="mr-2 h-4 w-4 text-muted-foreground" />
                        {spec.label}
                        {keyCapFor(spec.action) && <DropdownMenuShortcut>{keyCapFor(spec.action)}</DropdownMenuShortcut>}
                      </DropdownMenuItem>
                    );
                  })}
                </React.Fragment>
              ))}
              {senderMenu && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => { senderMenuAsked.current = true; }}>
                    <SlidersHorizontal aria-hidden className="mr-2 h-4 w-4 text-muted-foreground" />
                    {SENDER_SETTINGS_LABEL}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {/* The sender's menu hangs from the end of the strip, which stays while it is open. */}
          {senderMenu?.({ open: isSenderMenuOpen, onOpenChange: setSenderMenuOpen,
            anchor: <span aria-hidden className="pointer-events-none absolute bottom-0 right-1 h-0 w-0" /> })}
        </span>
      </span>
    </span>
  );
};
