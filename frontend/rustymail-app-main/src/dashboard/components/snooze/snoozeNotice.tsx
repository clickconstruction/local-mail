// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The one-line notices around a snooze, in the manner of the Delete key's
// (emailList/removalNotice.tsx): what happened, the mail's subject, one press.

import { ToastAction } from '../../../components/ui/toast';
import type { useToast } from '../../../hooks/use-toast';
import { UNDO_WINDOW_MS } from '../emailList/removalNotice';

type ShowToast = ReturnType<typeof useToast>['toast'];

const SHORT_NOTICE_MS = 2500;

/** "Snoozed until tomorrow 9:00 AM" with its Undo, shown the moment the mail leaves the list. */
export function showSnoozedNotice(toast: ShowToast, title: string, subject: string, onUndo: () => void) {
  return toast({
    size: 'compact',
    duration: UNDO_WINDOW_MS,
    title,
    description: subject,
    action: <ToastAction altText="Undo" onClick={onUndo}>Undo</ToastAction>,
  });
}

/** A mail is back in the Inbox; Show opens it. */
export function showBackNotice(toast: ShowToast, title: string, subject: string, onShow: () => void) {
  return toast({
    size: 'compact',
    duration: UNDO_WINDOW_MS,
    title,
    description: subject,
    action: <ToastAction altText="Show" onClick={onShow}>Show</ToastAction>,
  });
}

export function showShortNotice(toast: ShowToast, title: string, subject?: string) {
  return toast({ size: 'compact', duration: SHORT_NOTICE_MS, title, description: subject });
}
