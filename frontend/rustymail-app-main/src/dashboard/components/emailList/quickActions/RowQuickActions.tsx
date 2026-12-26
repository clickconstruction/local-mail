// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The strip of one-press actions on a mail row: Reply, Task, Move, Delete and a More
// menu that lists every action with its key, and in Focus where the sender is grouped. Pointing at a button writes its name and
// key beside the strip, inside the row, so nothing pops up over other mail.

import React, { useRef, useState } from 'react';
import { Ellipsis, FolderOpen, Forward, Hourglass, ListChecks, Reply, Trash2, type LucideIcon } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { SenderGroupMenu, type SenderGroupChoice } from '../InboxViews';
import type { Email } from '../types';
import { ROW_ACTION_GROUPS, STRIP_ACTIONS, keyCapFor, type RowAction, type RowActionSpec } from './rowActions';
import { STRIP_ANCHOR_CLASS_NAME, STRIP_BUTTON_CLASS_NAME, STRIP_DELETE_BUTTON_CLASS_NAME, STRIP_REVEAL_CLASS_NAME, STRIP_ROOMY_ONLY_CLASS_NAME, stripSurface } from './stripLook';

// Local Mail's own icons: Tasks and Waiting are the rail's, Move and Delete the row's.
const ICONS: Record<RowAction, LucideIcon> = {
  reply: Reply,
  forward: Forward,
  task: ListChecks,
  waiting: Hourglass,
  move: FolderOpen,
  trash: Trash2,
};

const MORE_LABEL = 'More actions';

export interface RowQuickActionsHandlers {
  /** Carry out an action on a mail. `anchor` is the strip's place in the row, for a list that opens under it. */
  onAction: (action: RowAction, email: Email, anchor: HTMLElement | null) => void;
  /** The row whose strip the pointer or the keyboard is on, or null when it has left. */
  onPointed: (uid: number | null) => void;
}

interface RowQuickActionsProps extends RowQuickActionsHandlers {
  email: Email;
  isSelected: boolean;
  /** In the Focus view: where this sender's mail is listed, offered in the More menu. */
  senderGroup?: SenderGroupChoice;
}

const KeyCap: React.FC<{ children: string }> = ({ children }) => (
  <kbd className="min-w-4 rounded border border-border bg-background/60 px-1 text-center font-sans text-[11px] leading-4 text-muted-foreground">{children}</kbd>
);

export const RowQuickActions: React.FC<RowQuickActionsProps> = ({ email, isSelected, senderGroup, onAction, onPointed }) => {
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
          onMouseEnter={() => onPointed(email.uid)} onMouseLeave={() => onPointed(null)}
          onFocus={() => onPointed(email.uid)} onBlur={() => onPointed(null)}>
          {hinted && (
            <span aria-hidden className="mr-1 flex items-center gap-1.5 text-xs font-medium text-foreground">
              {hinted.label}
              {hinted.keyCap && <KeyCap>{hinted.keyCap}</KeyCap>}
            </span>
          )}
          {STRIP_ACTIONS.map(stripButton)}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={MORE_LABEL} {...hintFor(MORE_LABEL)} className={`inline-flex ${STRIP_BUTTON_CLASS_NAME}`}>
                <Ellipsis aria-hidden className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {ROW_ACTION_GROUPS.map((group, index) => (
                <React.Fragment key={group[0].action}>
                  {index > 0 && <DropdownMenuSeparator />}
                  {group.map((spec) => {
                    const Icon = ICONS[spec.action];
                    return (
                      <DropdownMenuItem key={spec.action} onSelect={() => act(spec.action)}>
                        <Icon aria-hidden className="mr-2 h-4 w-4 text-muted-foreground" />
                        {spec.label}
                        <DropdownMenuShortcut>{keyCapFor(spec.action)}</DropdownMenuShortcut>
                      </DropdownMenuItem>
                    );
                  })}
                </React.Fragment>
              ))}
              {senderGroup && (
                <>
                  <DropdownMenuSeparator />
                  <SenderGroupMenu {...senderGroup} />
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </span>
    </span>
  );
};
