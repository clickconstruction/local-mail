// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a snooze is, as the server tells it (GET /dashboard/snoozes), and what
// state one is in. A snoozed mail stays in the server's Inbox; this computer
// hides it until its time, then shows it at the top again.

export type ReturnedBecause = 'time' | 'reply' | 'asked';

export interface Snooze {
  id: number;
  account_id: string;
  /** The mail's Message-ID: what a snooze holds on to, since a UID changes when mail moves. */
  message_id: string;
  /** Where the mail is in the Inbox now, and what a notice calls it. */
  uid: number | null;
  subject: string | null;
  from_name: string | null;
  wake_at: string;
  created_at: string;
  /** Set once the mail is back in the Inbox. It sorts by this from then on. */
  returned_at: string | null;
  returned_because: ReturnedBecause | null;
  /** Set once the owner has opened the mail after it came back. */
  seen_at: string | null;
  /** Its time passed while the app was not running. */
  missed: boolean;
}

// The mail list's name for the Snoozed list. No mail server has a folder called this.
export const SNOOZED_VIEW = '::snoozed';
export const SNOOZED_LABEL = 'Snoozed';
// What the reader says beside the Snoozed list while no mail is open.
export const SNOOZED_READER_HINT = 'Each mail here comes back to the top of the Inbox at its time. Press S on one to change when.';
const INBOX = 'INBOX';

export function isSnoozedView(folder: string): boolean {
  return folder === SNOOZED_VIEW;
}

/** The folder a mail shown under `folder` is really in: snoozed mail never leaves the Inbox. */
export function mailFolder(folder: string): string {
  return isSnoozedView(folder) ? INBOX : folder;
}

/** Only Inbox mail can be snoozed; in the Snoozed list the same press changes the time. */
export function canSnoozeIn(folder: string): boolean {
  return isSnoozedView(folder) || folder.toUpperCase() === INBOX;
}

/** Put away and not back yet. */
export function isAsleep(snooze: Snooze | undefined): boolean {
  return !!snooze && !snooze.returned_at;
}

/** Back in the Inbox. */
export function isBack(snooze: Snooze | undefined): boolean {
  return !!snooze && !!snooze.returned_at;
}

/** Back and not opened since: it draws the eye like unread mail. */
export function isFreshlyBack(snooze: Snooze | undefined): boolean {
  return isBack(snooze) && !snooze?.seen_at;
}

export function byMessageId(snoozes: readonly Snooze[]): Map<string, Snooze> {
  return new Map(snoozes.map((snooze) => [snooze.message_id, snooze]));
}

/** The snoozes that have come back since `known` was taken, oldest first. */
export function newlyBack(snoozes: readonly Snooze[], known: ReadonlySet<number>): Snooze[] {
  return snoozes
    .filter((snooze) => isBack(snooze) && !known.has(snooze.id))
    .sort((a, b) => Date.parse(a.returned_at!) - Date.parse(b.returned_at!));
}

// How often the server is asked what is snoozed while nothing is due: as often as the mail list asks.
export const SNOOZE_CHECK_MS = 30_000;
// How long after a wake-up's own time the server is asked, so that it has passed there too.
const AFTER_WAKE_MS = 500;

/** How long to wait before asking again: at the next wake-up, if one comes before the regular check. */
export function nextCheckMs(snoozes: readonly Snooze[] | undefined, now: number): number {
  const waits = (snoozes ?? []).filter(isAsleep).map((snooze) => Date.parse(snooze.wake_at) - now + AFTER_WAKE_MS);
  return Math.min(SNOOZE_CHECK_MS, ...waits.map((wait) => Math.max(AFTER_WAKE_MS, wait)));
}

/** What the notice and the reader say about a mail that is back. */
export function backTitle(snooze: Snooze): string {
  if (snooze.returned_because === 'reply') return 'Back early: a reply arrived';
  if (snooze.returned_because === 'asked') return 'Back in the Inbox';
  return 'Back from snooze';
}
