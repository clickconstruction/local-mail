// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Stands in for the server in the sender controls spike. `classify` is a port of
// src/dashboard/services/cache/focus.rs; the paging copies the server's sizes.
// The one thing here the real server does not do yet is collapse grouped senders
// into rows before it cuts the pages.

import type { Group, Pages, Section } from '../components/emailList/inbox';
import type { Email } from '../components/emailList/types';
import { mailOf, type ListItem } from '../components/senders/groupRows';

/** focus.rs PAGE_SIZE: rows per page of a Focus section. */
export const FOCUS_PAGE_ROWS = 5;
/** EmailList.tsx pageSize: rows per page of Classic. */
export const CLASSIC_PAGE_ROWS = 20;

const NEWSLETTER_NAMES = ['news', 'newsletter', 'newsletters', 'digest', 'marketing', 'promotions', 'deals', 'offers', 'promo', 'bulletin'];
const NEWSLETTER_SUBJECTS = ['weekly digest', 'daily digest', 'your weekly digest', 'your daily digest', 'monthly newsletter',
  'weekly newsletter', 'newsletter:', 'newsletter #'];
const NOTIFICATION_NAMES = ['noreply', 'donotreply', 'notification', 'notifications', 'notify', 'alert', 'alerts', 'receipts', 'receipt',
  'billing', 'reminders', 'tracking', 'automated', 'updates', 'mailerdaemon', 'orders', 'shipping'];
const NOTIFICATION_SUBJECTS = ['your verification code', 'your order has shipped', 'your receipt from ', 'security alert:',
  'your package has been delivered'];
const REPLY_SUBJECTS = ['re:', 'fw:', 'fwd:'];

export function classify(sender: string, subject: string): Group {
  const mailbox = sender.split('@')[0].split('+')[0];
  const name = mailbox.replace(/[-_.]/g, '');
  const lowered = subject.trimStart().toLowerCase();
  const starts = (patterns: string[]) => patterns.some(pattern => lowered.startsWith(pattern));
  if (starts(REPLY_SUBJECTS)) return 'people';
  if (NEWSLETTER_NAMES.includes(name) || starts(NEWSLETTER_SUBJECTS)) return 'newsletters';
  if (NOTIFICATION_NAMES.includes(name) || name.endsWith('noreply') || starts(NOTIFICATION_SUBJECTS)) return 'notifications';
  return 'people';
}

export const automaticFor = (email: Email): Group =>
  classify((email.from_address ?? '').trim().toLowerCase(), email.subject ?? '');

const eachMailARow = (emails: Email[]): ListItem[] => emails.map(email => ({ kind: 'mail', email }));
const SECTION_ORDER: Group[] = ['people', 'notifications', 'newsletters'];

interface FocusOptions {
  pages: Pages;
  sectionOf: (email: Email) => Group;
  /** Mail that goes to the top of People. */
  pinned?: (email: Email) => boolean;
  /** How a section's mail becomes rows. Default: one row per mail, as today. */
  rowsOf?: (emails: Email[]) => ListItem[];
}

/** What POST /dashboard/inbox/focus answers: three sections, each with one page of mail. */
export function focusSections(inbox: Email[], { pages, sectionOf, pinned, rowsOf = eachMailARow }: FocusOptions): Section[] {
  return SECTION_ORDER.map(group => {
    const mail = inbox.filter(email => sectionOf(email) === group);
    const ordered = pinned && group === 'people' ? [...mail.filter(pinned), ...mail.filter(email => !pinned(email))] : mail;
    const rows = rowsOf(ordered);
    const page_count = Math.max(1, Math.ceil(rows.length / FOCUS_PAGE_ROWS));
    const page = Math.min(Math.max(pages[group] ?? 1, 1), page_count);
    const shown = rows.slice((page - 1) * FOCUS_PAGE_ROWS, page * FOCUS_PAGE_ROWS);
    return { group, page, page_count, count: mail.length, emails: mailOf(shown) };
  });
}

/** One page of Classic: the inbox newest first. */
export function classicPage(inbox: Email[], page: number, rowsOf: (emails: Email[]) => ListItem[] = eachMailARow) {
  const rows = rowsOf(inbox);
  const pageCount = Math.max(1, Math.ceil(rows.length / CLASSIC_PAGE_ROWS));
  const current = Math.min(Math.max(page, 1), pageCount);
  return { emails: mailOf(rows.slice((current - 1) * CLASSIC_PAGE_ROWS, current * CLASSIC_PAGE_ROWS)), pageCount, page: current };
}
