// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Snooze on the mail list: S opens the picker for the open mail, the choice takes
// the mail out of the Inbox with an Undo, and Shift+S goes to the Snoozed list and back.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNow } from '@/hooks/useNow';
import type { useToast } from '../../../hooks/use-toast';
import type { Account } from '../../../types';
import type { Email, EmailContext } from '../emailList/types';
import SnoozePicker from './SnoozePicker';
import { SnoozedBar, SnoozedChip } from './SnoozedEntries';
import { SNOOZE_MAIL_EVENT, type SnoozeAsk } from './snoozeAsk';
import { SNOOZE_ON } from './snoozeFeature';
import { listSnoozeKey } from './snoozeKeys';
import { showShortNotice, showSnoozedNotice } from './snoozeNotice';
import type { RowSnooze } from './snoozeRows';
import { SNOOZED_VIEW, byMessageId, canSnoozeIn, isAsleep, isSnoozedView, type Snooze } from './snoozeState';
import { wakeLabel } from './snoozeTimes';
import { useSnoozeChanges, useSnoozes } from './useSnoozes';
import { useSnoozeReturns } from './useSnoozeReturns';

const INBOX = 'INBOX';
// Whether a Mac notification should say when a mail is back: remembered between snoozes.
const ALERT_KEY = 'localmail.snooze.notify';
// The list and the reader together (dashboard/MailPanes.tsx): the picker hangs from their right edge,
// under the reader's bar, whether or not the reader has its mail yet.
const PANES_SELECTOR = '[data-mail-panes]';
const OTHER_DIALOGS = '[role="dialog"], [role="alertdialog"]';

interface Args {
  currentAccount: Account | null;
  currentFolder: string;
  setCurrentFolder: (folder: string) => void;
  toast: ReturnType<typeof useToast>['toast'];
  listRef: React.RefObject<HTMLElement | null>;
  visibleEmails: readonly Email[];
  firstRowIndex: number | null;
  selectedUid?: number;
  /** The mail in the list's own preview, which is a dialog the keys still work in. */
  previewed: Email | null;
  leaveList: (email: Email) => () => void;
  showEmail: (uid: number) => void;
  onEmailSelect?: (context: EmailContext | undefined) => void;
}

const subjectOf = (email: Email) => email.subject || '(No subject)';
const problem = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

export function useListSnooze(args: Args) {
  const { currentAccount, currentFolder, setCurrentFolder, toast, listRef, visibleEmails, selectedUid, previewed, leaveList, showEmail } = args;
  const { data } = useSnoozes(currentAccount?.id);
  const changes = useSnoozeChanges();
  const now = useNow();
  const states = useMemo(() => byMessageId(data?.snoozes ?? []), [data]);
  // The mail the picker is open for, and where the picker hangs.
  const [picking, setPicking] = useState<{ email: Email; anchor: DOMRect | null } | null>(null);
  const [alert, setAlert] = useState(() => localStorage.getItem(ALERT_KEY) === 'true');
  const viewing = isSnoozedView(currentFolder);
  const stateOf = (email: Email): Snooze | undefined => (email.message_id && states.get(email.message_id)) || undefined;

  useSnoozeReturns({ ...args, accountId: currentAccount?.id, snoozes: data?.snoozes, states });

  const failed = (title: string, error: unknown) =>
    toast({ title, description: problem(error, 'The server did not answer'), variant: 'destructive' });

  const pick = (email: Email) => {
    const panes = listRef.current?.closest(PANES_SELECTOR) ?? listRef.current;
    if (canSnoozeIn(currentFolder)) setPicking({ email, anchor: panes?.getBoundingClientRect() ?? null });
    else showShortNotice(toast, 'Snooze works in the Inbox', 'Mail in other folders stays where it is.');
  };

  // The mail leaves the Inbox and the notice with its Undo shows at once; the
  // server is asked meanwhile, and a refusal puts everything back.
  const snoozeMail = async (email: Email, time: Date) => {
    if (!currentAccount) return;
    const back = leaveList(email);
    const asked = changes.snooze.mutateAsync({ account_id: currentAccount.id, folder: INBOX, uid: email.uid, wake_at: time.toISOString(), alert });
    let undone = false;
    const notice = showSnoozedNotice(toast, `Snoozed until ${wakeLabel(time, new Date())}`, subjectOf(email), () => {
      undone = true;
      asked.then(({ snooze }) => changes.cancel.mutateAsync(snooze.id))
        .then(() => { back(); showShortNotice(toast, 'Back in the Inbox', subjectOf(email)); })
        .catch((error) => failed('Undo Failed', error));
    });
    try {
      await asked;
      // The Inbox no longer lists it, so it need not be hidden: it must show when it is back.
      if (!undone) showEmail(email.uid);
    } catch (error) {
      back();
      notice.dismiss();
      failed('Not snoozed', error);
    }
  };

  const changeTime = async (email: Email, state: Snooze, time: Date) => {
    try {
      await changes.change.mutateAsync({ id: state.id, wake_at: time.toISOString(), alert });
      showSnoozedNotice(toast, `Snoozed until ${wakeLabel(time, new Date())}`, subjectOf(email), () => {
        changes.change.mutateAsync({ id: state.id, wake_at: state.wake_at, alert: state.alert })
          .catch((error) => failed('Undo Failed', error));
      });
    } catch (error) {
      failed('Snooze not changed', error);
    }
  };

  // Back to the Inbox now. The notice that it is back is the same one its time would bring.
  const wakeNow = async (email: Email) => {
    const state = stateOf(email);
    if (!state || !isAsleep(state)) return;
    const back = viewing ? leaveList(email) : undefined;
    try {
      await changes.wake.mutateAsync(state.id);
      showEmail(email.uid);
    } catch (error) {
      back?.();
      failed('Not brought back', error);
    }
  };

  const choose = (time: Date) => {
    const email = picking?.email;
    setPicking(null);
    if (!email) return;
    const state = stateOf(email);
    void (state && isAsleep(state) ? changeTime(email, state, time) : snoozeMail(email, time));
  };

  // Kept in refs so the one listener always acts on what is on screen now.
  const onKey = useRef<(event: KeyboardEvent) => void>(() => {});
  const onAsked = useRef<(ask: SnoozeAsk) => void>(() => {});
  useEffect(() => {
    onKey.current = (event) => {
      const key = event.defaultPrevented ? null : listSnoozeKey(event, event.target as HTMLElement | null);
      // The list stays mounted behind the other screens, and another dialog owns its keys.
      if (!key || !listRef.current?.offsetParent) return;
      if (document.querySelectorAll(OTHER_DIALOGS).length > (previewed ? 1 : 0)) return;
      // Without this the S would also be typed into the picker's field.
      event.preventDefault();
      if (key === 'view') return setCurrentFolder(viewing ? INBOX : SNOOZED_VIEW);
      const open = previewed ?? visibleEmails.find((email) => email.uid === selectedUid);
      if (open) pick(open);
      else showShortNotice(toast, 'Open a mail to snooze it');
    };
    onAsked.current = ({ uid, action }) => {
      if (!listRef.current?.offsetParent) return;
      const email = visibleEmails.find((one) => one.uid === uid);
      if (!email) return void showShortNotice(toast, 'Not snoozed', 'This mail is not on the page of the list you are on.');
      if (action === 'pick') pick(email);
      else void wakeNow(email);
    };
  });
  useEffect(() => {
    if (!SNOOZE_ON) return;
    const key = (event: KeyboardEvent) => onKey.current(event);
    const asked = (event: Event) => onAsked.current((event as CustomEvent<SnoozeAsk>).detail);
    window.addEventListener('keydown', key);
    window.addEventListener(SNOOZE_MAIL_EVENT, asked);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener(SNOOZE_MAIL_EVENT, asked);
    };
  }, []);

  if (!SNOOZE_ON) return { viewing: false, rows: undefined, bar: null, chip: null, layer: null };

  // A press on a row's own button must not also open the row's mail.
  const rows: RowSnooze = {
    states, grouped: viewing, now: new Date(now),
    pick: (email, event) => { event.stopPropagation(); pick(email); },
    wake: (email, event) => { event.stopPropagation(); void wakeNow(email); },
  };
  const pickedState = picking ? stateOf(picking.email) : undefined;
  return {
    viewing,
    rows,
    bar: viewing ? <SnoozedBar backToInbox={() => setCurrentFolder(INBOX)} /> : null,
    chip: <SnoozedChip count={data?.count ?? 0} open={() => setCurrentFolder(SNOOZED_VIEW)} />,
    layer: picking && (
      <SnoozePicker about={`${picking.email.from_name || picking.email.from_address || 'Unknown sender'} · ${subjectOf(picking.email)}`}
        snoozedUntil={pickedState && isAsleep(pickedState) ? new Date(pickedState.wake_at) : undefined} anchor={picking.anchor}
        alert={alert} onAlertChange={(next) => { setAlert(next); localStorage.setItem(ALERT_KEY, String(next)); }}
        onChoose={choose} onWakeNow={() => { const { email } = picking; setPicking(null); void wakeNow(email); }}
        onClose={() => setPicking(null)} />
    ),
  };
}
