// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Notices a snoozed mail coming back: says so once, offers to show it, and lets
// its marker go quiet when it has been opened.

import { useEffect, useRef } from 'react';
import type { useToast } from '../../../hooks/use-toast';
import { NOT_IN_A_LIST, type Email, type EmailContext } from '../emailList/types';
import { showBackNotice } from './snoozeNotice';
import { backTitle, isBack, isFreshlyBack, isSnoozedView, newlyBack, type Snooze } from './snoozeState';
import { useRefreshSnoozes, useSnoozeChanges } from './useSnoozes';

const INBOX = 'INBOX';
// How long a mail asked for with Show may take to be listed and still be opened.
const SHOW_WAIT_MS = 15000;

interface Args {
  accountId: string | undefined;
  /** Every snooze of the account, or nothing while they are not known yet. */
  snoozes: readonly Snooze[] | undefined;
  states: ReadonlyMap<string, Snooze>;
  currentFolder: string;
  setCurrentFolder: (folder: string) => void;
  toast: ReturnType<typeof useToast>['toast'];
  visibleEmails: readonly Email[];
  firstRowIndex: number | null;
  selectedUid?: number;
  onEmailSelect?: (context: EmailContext | undefined) => void;
}

const subjectOf = (snooze: Snooze) => snooze.subject || '(No subject)';

export function useSnoozeReturns({ accountId, snoozes, states, currentFolder, setCurrentFolder, toast, visibleEmails, firstRowIndex, selectedUid, onEmailSelect }: Args) {
  const refresh = useRefreshSnoozes();
  const { seen } = useSnoozeChanges();

  // Show: go to the Inbox and open the mail once the list there holds it.
  const wanted = useRef<{ messageId: string; until: number } | null>(null);
  const show = (snooze: Snooze) => {
    wanted.current = { messageId: snooze.message_id, until: Date.now() + SHOW_WAIT_MS };
    setCurrentFolder(INBOX);
  };
  useEffect(() => {
    const want = wanted.current;
    if (!want || currentFolder.toUpperCase() !== INBOX) return;
    if (Date.now() > want.until) return void (wanted.current = null);
    const at = visibleEmails.findIndex((mail) => mail.message_id === want.messageId);
    if (at === -1) return;
    wanted.current = null;
    const mail = visibleEmails[at];
    onEmailSelect?.({ uid: mail.uid, message_id: mail.message_id, index: firstRowIndex === null ? NOT_IN_A_LIST : firstRowIndex + at });
  }); // every render: the Inbox can already hold the mail when Show is pressed

  // The snoozes already known to be back, per account, so each return is said once.
  const known = useRef<{ accountId: string; ids: Set<number> } | null>(null);
  useEffect(() => {
    if (!snoozes || !accountId) return;
    if (known.current?.accountId !== accountId) {
      known.current = { accountId, ids: new Set(snoozes.filter(isBack).map((snooze) => snooze.id)) };
      // What came back while the app was not running is said in one notice at the start.
      const missed = snoozes.filter((snooze) => isFreshlyBack(snooze) && snooze.missed);
      if (missed.length === 1) showBackNotice(toast, 'Back while the app was closed', subjectOf(missed[0]), () => show(missed[0]));
      else if (missed.length > 1) {
        showBackNotice(toast, `${missed.length} came back while the app was closed`, 'They are at the top of the Inbox.', () => setCurrentFolder(INBOX));
      }
      return;
    }
    const back = newlyBack(snoozes, known.current.ids);
    if (back.length === 0) return;
    for (const snooze of back) {
      known.current.ids.add(snooze.id);
      showBackNotice(toast, backTitle(snooze), subjectOf(snooze), () => show(snooze));
    }
    // The Inbox is asked again now, not at its next half-minute.
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snoozes, accountId]);

  // Opening a mail that is back is what lets its marker go quiet.
  const open = isSnoozedView(currentFolder) ? undefined : visibleEmails.find((mail) => mail.uid === selectedUid);
  const openState = open?.message_id ? states.get(open.message_id) : undefined;
  const unseenId = openState && isFreshlyBack(openState) ? openState.id : undefined;
  useEffect(() => {
    if (unseenId !== undefined) seen.mutate(unseenId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unseenId]);
}
