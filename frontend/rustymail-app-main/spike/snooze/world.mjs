// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// One pretend mailbox for the snooze spike: the mail, where it is, and which of it
// is snoozed. It stands in for the Rust server's cache and for the table and the
// wake-up job a real snooze would add. Nothing here talks to a mail server.

import { ACCOUNTS, FOLDERS, buildMail, replyTo } from './fixtures.mjs';

const INBOX = 'INBOX';
const TRASH = 'Trash';
// A wake-up this long overdue when it is noticed happened "while the app was closed".
const MISSED_AFTER_MS = 60_000;

export class World {
  constructor() {
    this.reset();
  }

  reset() {
    this.mail = buildMail(Date.now());
    this.snoozes = [];
    this.decisions = [];
    this.nextId = 5000;
  }

  accounts() {
    return ACCOUNTS.map((account) => ({
      id: account.id, account_name: account.name, email_address: account.id, provider_type: 'other',
      imap_host: 'imap.invalid', imap_port: 993, imap_user: account.id, imap_use_tls: true, imap_use_starttls: false,
      is_active: true, is_default: account.isDefault,
    }));
  }

  // ---- snooze state -------------------------------------------------------

  /** Brings every snooze whose time has come back to the inbox. Called before any read. */
  settle(now = Date.now()) {
    for (const snooze of this.snoozes) {
      if (snooze.returned_at || Date.parse(snooze.wake_at) > now) continue;
      snooze.returned_at = new Date(now).toISOString();
      snooze.returned_because = 'time';
      snooze.missed = now - Date.parse(snooze.wake_at) > MISSED_AFTER_MS;
    }
  }

  snoozeOf(mail) {
    return this.snoozes.find((snooze) => snooze.account_id === mail.account_id && snooze.message_id === mail.message_id);
  }

  isAsleep(mail) {
    const snooze = this.snoozeOf(mail);
    return !!snooze && !snooze.returned_at;
  }

  isFreshlyBack(mail) {
    const snooze = this.snoozeOf(mail);
    return !!snooze?.returned_at && !snooze.seen_at;
  }

  withSnooze(mail) {
    const snooze = this.snoozeOf(mail);
    return snooze ? { ...mail, snooze: { ...snooze } } : mail;
  }

  // A returned mail sorts by when it came back, so it is at the top then and new mail lands above it.
  sortTime(mail) {
    const snooze = this.snoozeOf(mail);
    return Date.parse(snooze?.returned_at ?? mail.date);
  }

  // ---- reads --------------------------------------------------------------

  inFolder(accountId, folder) {
    this.settle();
    return this.mail
      .filter((mail) => mail.account_id === accountId && mail.folder === folder && !this.isAsleep(mail))
      .sort((a, b) => this.sortTime(b) - this.sortTime(a) || b.uid - a.uid)
      .map((mail) => this.withSnooze(mail));
  }

  /** Every snooze of the account, asleep or back, each with what a notice needs to name its mail. */
  snoozeRows(accountId) {
    this.settle();
    return this.snoozes.filter((snooze) => snooze.account_id === accountId).map((snooze) => {
      const mail = this.mail.find((one) => one.account_id === accountId && one.message_id === snooze.message_id);
      return { ...snooze, uid: mail?.uid ?? null, subject: mail?.subject ?? null, from_name: mail?.from_name ?? null };
    });
  }

  /** The Snoozed list: what is asleep, soonest back first. */
  snoozed(accountId) {
    this.settle();
    return this.mail
      .filter((mail) => mail.account_id === accountId && this.isAsleep(mail))
      .map((mail) => this.withSnooze(mail))
      .sort((a, b) => Date.parse(a.snooze.wake_at) - Date.parse(b.snooze.wake_at));
  }

  folders(accountId) {
    this.settle();
    const details = FOLDERS.map((name) => {
      const here = this.mail.filter((mail) => mail.account_id === accountId && mail.folder === name && !this.isAsleep(mail));
      return {
        name, total_messages: here.length, cached_count: here.length,
        // A mail that is back and not opened since counts like unread mail until it is.
        unseen_messages: here.filter((mail) => !mail.flags.includes('Seen') || this.isFreshlyBack(mail)).length,
        last_sync: new Date().toISOString(),
      };
    });
    return { account_id: accountId, folders: FOLDERS, folder_details: details };
  }

  find(accountId, folder, uid) {
    const mail = this.mail.find((one) => one.account_id === accountId && one.folder === folder && one.uid === uid);
    return mail ? this.withSnooze(mail) : null;
  }

  focus(accountId) {
    const inbox = this.inFolder(accountId, INBOX);
    return ['people', 'notifications', 'newsletters'].map((group) => {
      const emails = inbox.filter((mail) => mail.group === group);
      return { group, page: 1, page_count: 1, count: emails.length, emails };
    });
  }

  // ---- snooze writes ------------------------------------------------------

  snooze({ account_id, folder, uid, wake_at, alert }) {
    const mail = this.mail.find((one) => one.account_id === account_id && one.folder === folder && one.uid === uid);
    if (!mail) return { status: 404, body: { error: 'This mail is no longer in the folder.' } };
    if (folder !== INBOX) return { status: 400, body: { error: 'Only mail in the inbox can be snoozed.' } };
    if (!(Date.parse(wake_at) > Date.now())) return { status: 400, body: { error: 'Choose a time that is still to come.' } };
    this.snoozes = this.snoozes.filter((snooze) => !(snooze.account_id === account_id && snooze.message_id === mail.message_id));
    const snooze = {
      id: this.nextId++, account_id, message_id: mail.message_id, wake_at: new Date(wake_at).toISOString(),
      alert: !!alert, created_at: new Date().toISOString(), returned_at: null, returned_because: null, seen_at: null, missed: false,
    };
    this.snoozes.push(snooze);
    return { status: 200, body: { snooze } };
  }

  change(id, { wake_at, alert }) {
    const snooze = this.snoozes.find((one) => one.id === id);
    if (!snooze) return { status: 404, body: { error: 'That snooze has ended.' } };
    if (wake_at !== undefined) {
      if (!(Date.parse(wake_at) > Date.now())) return { status: 400, body: { error: 'Choose a time that is still to come.' } };
      snooze.wake_at = new Date(wake_at).toISOString();
    }
    if (alert !== undefined) snooze.alert = !!alert;
    return { status: 200, body: { snooze } };
  }

  /** Undo: as if it had never been snoozed. The mail is back at its own place. */
  cancel(id) {
    const before = this.snoozes.length;
    this.snoozes = this.snoozes.filter((snooze) => snooze.id !== id);
    return { status: before === this.snoozes.length ? 404 : 200, body: {} };
  }

  /** Brings a mail back now, to the top of the inbox, the way its time coming would. */
  wake(id, because = 'asked', at = Date.now()) {
    const snooze = this.snoozes.find((one) => one.id === id);
    if (!snooze) return { status: 404, body: { error: 'That snooze has ended.' } };
    snooze.returned_at = new Date(at).toISOString();
    snooze.returned_because = because;
    return { status: 200, body: { snooze } };
  }

  /** The owner has opened the mail since it came back: the marker can go quiet. */
  seen(id) {
    const snooze = this.snoozes.find((one) => one.id === id);
    if (snooze?.returned_at) snooze.seen_at = new Date().toISOString();
    return { status: 200, body: {} };
  }

  // ---- the moves the dashboard already has ---------------------------------

  move(accountId, folder, uid, toFolder) {
    const mail = this.mail.find((one) => one.account_id === accountId && one.folder === folder && one.uid === uid);
    if (!mail) return null;
    const decision = { id: this.nextId++, mail, from_folder: folder, from_uid: uid };
    mail.folder = toFolder;
    mail.uid = this.nextId++;
    this.snoozes = this.snoozes.filter((snooze) => !(snooze.account_id === accountId && snooze.message_id === mail.message_id));
    this.decisions.push(decision);
    return decision.id;
  }

  trash(accountId, folder, uid) {
    return this.move(accountId, folder, uid, TRASH);
  }

  undo(decisionId) {
    const decision = this.decisions.find((one) => one.id === decisionId);
    if (!decision) return false;
    decision.mail.folder = decision.from_folder;
    decision.mail.uid = this.nextId++;
    return true;
  }

  // ---- what the comparison page can make happen ----------------------------

  /** The next mail due back comes back now, as if its time had come. */
  wakeNext({ missed = false } = {}) {
    const next = this.snoozes.filter((snooze) => !snooze.returned_at)
      .sort((a, b) => Date.parse(a.wake_at) - Date.parse(b.wake_at))[0];
    if (!next) return { status: 409, body: { error: 'Nothing is snoozed.' } };
    const now = Date.now();
    // "While the app was closed": the time passed an hour ago and is only noticed now.
    next.wake_at = new Date(missed ? now - 3_600_000 : now).toISOString();
    this.settle(now);
    return { status: 200, body: { snooze: next } };
  }

  /** A reply arrives on the conversation of the next mail due back, which ends its snooze early. */
  replyArrives() {
    const next = this.snoozes.filter((snooze) => !snooze.returned_at)
      .sort((a, b) => Date.parse(a.wake_at) - Date.parse(b.wake_at))[0];
    if (!next) return { status: 409, body: { error: 'Nothing is snoozed.' } };
    const original = this.mail.find((mail) => mail.account_id === next.account_id && mail.message_id === next.message_id);
    const now = Date.now();
    // The snoozed mail comes back just under the reply that woke it.
    this.wake(next.id, 'reply', now - 1);
    this.mail.push(replyTo(original, this.nextId++, this.nextId++, now));
    return { status: 200, body: { snooze: next } };
  }
}
