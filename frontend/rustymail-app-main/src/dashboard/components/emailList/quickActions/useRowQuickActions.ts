// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// What each quick action does in the mail list, whether it was asked for with a press
// on a row's strip or with its key: which window or list it opens and what it asks
// the server.

import { useState } from 'react';
import type { DecisionDetails } from '../../process/DecisionPanel';
import { askSnooze } from '../../snooze/snoozeAsk';
import type { Email } from '../types';
import type { PointedBy, RowQuickActionsHandlers } from './RowQuickActions';
import type { RowAction } from './rowActions';
import { useFollowUpActions } from './useFollowUpActions';
import { useRowActionKeys } from './useRowActionKeys';

/** A reply or a forward asked for from a row. */
export interface RowCompose {
  mode: 'reply' | 'forward';
  email: Email;
  // Who a forward goes to, when that is already known.
  forwardTo?: string;
  // Carried out once the mail has been sent.
  afterSend?: () => void;
}

interface FolderListPlace {
  email: Email;
  x: number;
  y: number;
}

// The folder list's own width and the room it needs to stay inside the window
// (FolderMovePopup.tsx), and its gap below the row.
const FOLDER_LIST_WIDTH_PX = 200;
const FOLDER_LIST_ROOM_PX = 216;
const FOLDER_LIST_GAP_PX = 4;

interface UseRowQuickActionsArgs {
  accountId: string | undefined;
  currentFolder: string;
  /** The rows on screen. */
  visibleEmails: Email[];
  /** UID of the mail in the reading pane. */
  selectedUid?: number;
  /** The mail in the list's own preview, when that is open. */
  previewEmail: Email | null;
  /** Whether the list is the screen showing: it stays mounted behind the others. */
  isListShowing: () => boolean;
  isFolderListOpen: boolean;
  openFolderList: (place: FolderListPlace) => void;
  openComposeWindow: () => void;
  removeEmail: (email: Email) => void;
}

export function useRowQuickActions(args: UseRowQuickActionsArgs) {
  const { accountId, currentFolder, visibleEmails, previewEmail } = args;
  // The pointer and the keyboard can each be on a strip; where both are, the pointer's row has the keys.
  const [on, setOn] = useState<Record<PointedBy, number | null>>({ pointer: null, keyboard: null });
  const pointedUid = on.pointer ?? on.keyboard;
  const [compose, setCompose] = useState<RowCompose | null>(null);
  const [waitingFor, setWaitingFor] = useState<Email | null>(null);
  const followUps = useFollowUpActions(accountId, currentFolder);

  const write = (request: RowCompose) => {
    setCompose(request);
    args.openComposeWindow();
  };

  // Under the row, its right edge on the strip's. Opened after the press that asked for
  // it has finished, or that same press would close the list again.
  const showFolderList = (email: Email, anchor: HTMLElement | null) => {
    const strip = anchor?.getBoundingClientRect();
    if (!strip) return;
    const x = Math.max(0, Math.min(strip.right - FOLDER_LIST_WIDTH_PX, window.innerWidth - FOLDER_LIST_ROOM_PX));
    window.setTimeout(() => args.openFolderList({ email, x, y: strip.bottom + FOLDER_LIST_GAP_PX }), 0);
  };

  const runAction = (action: RowAction, email: Email, anchor: HTMLElement | null) => {
    switch (action) {
      case 'reply':
      case 'forward':
        return write({ mode: action, email });
      case 'task':
        return void followUps.addToTasks(email);
      case 'waiting':
        return setWaitingFor(email);
      // The list's snooze owns the picker and the rows (snooze/useListSnooze.tsx).
      case 'snooze':
        return askSnooze(email.uid, 'pick');
      case 'wake':
        return askSnooze(email.uid, 'wake');
      case 'move':
        return showFolderList(email, anchor);
      case 'trash':
        return args.removeEmail(email);
    }
  };

  const confirmWaiting = async (details: DecisionDetails) => {
    const email = waitingFor;
    if (!email || !details.followUp) return;
    const choices = { followUp: details.followUp, folder: details.folder, remember: details.remember };
    if (details.forwardFirst) {
      setWaitingFor(null);
      return write({
        mode: 'forward',
        email,
        forwardTo: details.followUp.person_address,
        afterSend: () => void followUps.keepTrack(email, 'delegate', choices),
      });
    }
    if (await followUps.keepTrack(email, 'delegate', choices)) setWaitingFor(null);
  };

  // In the preview the keys are for the mail it shows, wherever that is in the list.
  const keyEmails = previewEmail ? [previewEmail] : visibleEmails;
  useRowActionKeys({
    isActive: () => args.isListShowing() && !args.isFolderListOpen,
    openUid: previewEmail?.uid ?? args.selectedUid,
    pointedUid: previewEmail ? null : pointedUid,
    visibleUids: keyEmails.map((email) => email.uid),
    ownDialogs: previewEmail ? 1 : 0,
    onKeyAction: (action, uid) => {
      const email = keyEmails.find((mail) => mail.uid === uid);
      if (email) runAction(action, email, document.querySelector<HTMLElement>(`[data-quick-actions-uid="${uid}"]`));
    },
  });

  const quickActions: RowQuickActionsHandlers = {
    onAction: runAction,
    onPointed: (uid, by) => setOn((previous) => ({ ...previous, [by]: uid })),
  };
  return {
    quickActions,
    // The row whose strip is pointed at, for the keys of other features of the list.
    pointedUid: previewEmail ? null : pointedUid,
    compose,
    closeCompose: () => setCompose(null),
    waitingFor,
    closeWaiting: () => setWaitingFor(null),
    confirmWaiting,
    isBusy: followUps.isBusy,
  };
}
