// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The one-line notices around a mail leaving the list: "Deleted" or "Moved to …" with
// its Undo, shown the moment the mail leaves, and what the Undo is doing.

import { ToastAction } from '../../../components/ui/toast';
import type { useToast } from '../../../hooks/use-toast';

type ShowToast = ReturnType<typeof useToast>['toast'];

/** How long the Undo stays on screen. Pointing at the notice holds it there. */
export const UNDO_WINDOW_MS = 8000;
/** How long a notice with nothing to press stays. */
export const SHORT_NOTICE_MS = 2500;

export function showDeletedNotice(toast: ShowToast, subject: string, onUndo: () => void) {
  return toast({
    size: 'compact',
    duration: UNDO_WINDOW_MS,
    title: 'Deleted',
    description: subject,
    action: <ToastAction altText="Undo" onClick={onUndo}>Undo</ToastAction>,
  });
}

/** The same notice for a mail moved to a folder chosen for it. */
export function showMovedNotice(toast: ShowToast, folderName: string, subject: string, onUndo: () => void) {
  return toast({
    size: 'compact',
    duration: UNDO_WINDOW_MS,
    title: `Moved to ${folderName}`,
    description: subject,
    action: <ToastAction altText="Undo" onClick={onUndo}>Undo</ToastAction>,
  });
}

/** Stays until the server has answered the Undo. */
export function showPuttingBackNotice(toast: ShowToast, subject: string) {
  return toast({ size: 'compact', duration: Infinity, title: 'Putting back…', description: subject });
}

export function showPutBackNotice(toast: ShowToast, subject: string) {
  return toast({ size: 'compact', duration: SHORT_NOTICE_MS, title: 'Put back', description: subject });
}
