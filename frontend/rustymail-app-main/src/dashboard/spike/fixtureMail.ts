// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A made-up inbox for the sender controls spike. Every sender is fictional and
// every address is under example.test, which can never receive mail.

import type { Email } from '../components/emailList/types';

export const SPIKE_ACCOUNT = 'you@example.test';

// Stands in for the public mail providers in the spike, so "By domain" can be seen refused.
export const SPIKE_SHARED_PROVIDER = 'freemail.example.test';

interface Sender { name: string; address: string }

export const SENDERS = {
  jonas: { name: 'Jonas Brandt', address: 'jonas@brandtjoinery.example.test' },
  mira: { name: 'Mira Okafor', address: 'mira@brandtjoinery.example.test' },
  ada: { name: 'Ada Whitlow', address: 'ada@freemail.example.test' },
  theo: { name: 'Theo Lindqvist', address: 'theo@freemail.example.test' },
  tracking: { name: 'Parcelhop', address: 'tracking@parcelhop.example.test' },
  orders: { name: 'Parcelhop', address: 'orders@parcelhop.example.test' },
  ledgerly: { name: 'Ledgerly', address: 'receipts@ledgerly.example.test' },
  bank: { name: 'Northwind Bank', address: 'alerts@northwindbank.example.test' },
  cinema: { name: 'Harbor Cinema', address: 'noreply@harborcinema.example.test' },
  codeyard: { name: 'Codeyard', address: 'notifications@codeyard.example.test' },
  tidewater: { name: 'The Tidewater Weekly', address: 'newsletter@tidewater.example.test' },
  fieldnotes: { name: 'Fieldnotes', address: 'digest@fieldnotes.example.test' },
  wordsmith: { name: 'Wordsmith Daily', address: 'hello@wordsmithdaily.example.test' },
} satisfies Record<string, Sender>;

/**
 * A few settings to start the comparison from: a word-a-day mailing filed as the
 * newsletter it is and shown as one row, a parcel company's two addresses as one
 * row, and the bank marked as priority.
 */
export const EXAMPLE_SETTINGS = {
  senders: {
    [SENDERS.wordsmith.address]: { category: 'newsletters', grouped: true },
    [SENDERS.bank.address]: { priority: true },
  },
  groupedDomains: ['parcelhop.example.test'],
} as const;

type Who = keyof typeof SENDERS;
// who, hours ago, subject, first line, unread, has an attachment
type Row = [Who, number, string, string, boolean?, boolean?];

const ROWS: Row[] = [
  ['jonas', 1, 'Re: Kitchen shelving drawings', 'The revised drawings are attached. The left bay is now 40 mm narrower so the door clears the radiator.', true, true],
  ['tracking', 1.5, 'Out for delivery: order 5521', 'Your parcel is on the van and should arrive between 1 and 3 pm.', true],
  ['wordsmith', 2.5, 'Word of the day: petrichor', 'The pleasant, earthy smell that comes with the first rain after a dry spell.', true],
  ['codeyard', 3, '[shelf-planner] Build passed on main', 'All 214 checks passed in 3 minutes 12 seconds.', true],
  ['bank', 4, 'Security alert: new sign-in', 'We noticed a sign-in from a new device. If this was you, there is nothing to do.', true],
  ['codeyard', 5, '[shelf-planner] Mira opened pull request 88', 'Adds the cut list export. Two files changed.', true],
  ['ada', 20, 'Lunch on Thursday?', 'I am in town until Friday. The place by the canal does a good soup, if you are free around one.'],
  ['tracking', 22, 'Order 5521 has left the depot', 'It is on its way to the local delivery office.', true],
  ['tidewater', 23, 'This week: the ferry timetable changes', 'Also inside: the harbour market moves indoors, and a reader asks about the old lighthouse.', true],
  ['wordsmith', 26, 'Word of the day: sonder', 'The realisation that each passer-by has a life as vivid as your own.'],
  ['orders', 27, 'We have your order 5521', 'The sender handed your parcel to us this morning.'],
  ['mira', 29, 'Invoice 1042 for the oak order', 'Please find the invoice attached. Payment is due within 30 days.', false, true],
  ['codeyard', 30, '[shelf-planner] Build failed on cut-list', 'One check failed: unit tests. See the log for the two failing cases.'],
  ['ledgerly', 31, 'Your receipt from Ledgerly', 'Thanks for your payment. Your plan renews on January 22.', false, true],
  ['fieldnotes', 33, 'Your weekly digest: five notes worth keeping', 'A short list this week: on sharpening, on glue-up order, and three more.', true],
  ['theo', 46, 'Photos from the workshop visit', 'Here are the ones that came out. The one of the bandsaw is my favourite.', false, true],
  ['wordsmith', 50, 'Word of the day: apricity', 'The warmth of the sun in winter.'],
  ['tracking', 52, 'Delivered: order 5498', 'Left with a neighbour at number 14.'],
  ['codeyard', 54, '[shelf-planner] Jonas commented on pull request 85', 'Looks right to me. One question about the rounding on line 40.'],
  ['bank', 55, 'Your statement is ready', 'Your December statement is ready to view in online banking.'],
  ['jonas', 58, 'Re: Delivery slot for the worktop', 'Tuesday morning suits us. I will bring the trestles.'],
  ['tracking', 70, 'Out for delivery: order 5498', 'Your parcel is on the van and should arrive between 9 and 11 am.'],
  ['cinema', 72, 'Your tickets for Saturday', 'Two seats, row F. Doors open at 7:15 pm.'],
  ['wordsmith', 74, 'Word of the day: susurrus', 'A whispering or rustling sound.'],
  ['tidewater', 76, 'This week: frost on the towpath', 'Also inside: where to find chestnuts, and the library extends its hours.'],
  ['orders', 78, 'Thanks for your order 5498', 'We are getting it ready. You will hear from us when it ships.'],
  ['ada', 80, 'Re: The book you mentioned', 'Found it. I will bring it on Thursday.'],
  ['codeyard', 82, '[shelf-planner] Build passed on cut-list', 'All 212 checks passed in 3 minutes 4 seconds.'],
  ['ledgerly', 96, 'Your receipt from Ledgerly', 'Thanks for your payment for the extra seat.'],
  ['wordsmith', 98, 'Word of the day: gloaming', 'Twilight; dusk.'],
  ['fieldnotes', 100, 'Your weekly digest: notes on finishing', 'Oil or wax, and why the answer is sometimes both.'],
  ['tracking', 102, 'Order 5498 has left the depot', 'It is on its way to the local delivery office.'],
  ['mira', 104, 'Timber prices for January', 'The oak has gone up a little. Ash is steady. The list is below.'],
  ['codeyard', 120, '[shelf-planner] Theo opened issue 31', 'The cut list rounds up twice when the board is exactly 2.4 m.'],
  ['bank', 122, 'A payment has left your account', 'A scheduled payment was made this morning.'],
  ['wordsmith', 124, 'Word of the day: defenestrate', 'To throw out of a window.'],
  ['tidewater', 126, 'This week: the winter fair', 'Also inside: road closures on Saturday and a new bakery on Mill Lane.'],
  ['jonas', 128, 'Quote for the hallway shelving', 'I have priced it both ways, with and without the lighting.', false, true],
  ['theo', 140, 'Borrowing the router', 'Could I have it for the weekend? I will bring it back with a new bit.'],
  ['ledgerly', 150, 'Your receipt from Ledgerly', 'Thanks for your payment. Your plan renews on December 22.'],
  ['fieldnotes', 152, 'Your weekly digest: a bench in a weekend', 'Three readers sent in their builds. One of them used no screws at all.'],
  ['codeyard', 160, '[shelf-planner] Build passed on main', 'All 209 checks passed in 2 minutes 58 seconds.'],
  ['tracking', 170, 'We have your order 5476', 'The sender handed your parcel to us this morning.'],
  ['tidewater', 190, 'This week: lights on the quay', 'Also inside: the choir needs tenors, and the tide tables for the month.'],
  ['ada', 200, 'Thursday is on', 'One o’clock by the canal. I will book.'],
  ['orders', 210, 'Thanks for your order 5476', 'We are getting it ready. You will hear from us when it ships.'],
  ['fieldnotes', 220, 'Your weekly digest: what to do with offcuts', 'Wedges, shims, and a surprisingly good doorstop.'],
  ['jonas', 230, 'Re: Hinges', 'The soft-close ones are worth the extra. I will order six.'],
];

const HOUR_MS = 3_600_000;

// The real server keys a sender by a SHA-256 of account and address. Any 64 hex
// characters do for the spike: the dashboard only ever hands the key back.
const fakeSenderKey = (address: string) =>
  Array.from(address, char => char.charCodeAt(0).toString(16).padStart(2, '0')).join('').padEnd(64, '0').slice(0, 64);

function toEmail([who, hoursAgo, subject, text, unread, attachment]: Row, index: number, now: number): Email {
  const { name, address } = SENDERS[who];
  const date = new Date(now - hoursAgo * HOUR_MS).toISOString();
  const uid = ROWS.length - index;
  return {
    id: uid, uid, message_id: `<spike-${uid}@example.test>`, subject, from_address: address, from_name: name,
    to_addresses: [SPIKE_ACCOUNT], date, internal_date: date, flags: unread ? [] : ['Seen'], body_text: text,
    has_attachments: !!attachment, sender_key: fakeSenderKey(address),
  };
}

/** The made-up inbox, newest first, dated back from now. */
export const fixtureInbox = (now = Date.now()): Email[] => ROWS.map((row, index) => toEmail(row, index, now));

/** A mail that has just arrived from one of the made-up senders. */
export function arrivingMail(who: Who, uid: number, now = Date.now()): Email {
  const time = new Date(now).toLocaleTimeString();
  return { ...toEmail([who, 0, 'Test mail, delivered at ' + time, 'A mail delivered by the spike to show what a new arrival does.', true], 0, now),
    id: uid, uid, message_id: `<spike-${uid}@example.test>` };
}
