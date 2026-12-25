// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Fictional mail for the snooze spike. Every person, company and address here is
// made up, and the addresses use the reserved .example domain.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const ACCOUNTS = [
  { id: 'rowan@harborlane.example', name: 'Harbor Lane Studio', isDefault: true },
  { id: 'rowan.ellery@fernmail.example', name: 'Personal', isDefault: false },
];

export const FOLDERS = ['INBOX', 'Drafts', 'Sent', 'Archive', 'Junk', 'Trash', 'Clients', 'Clients/Okafor', 'Clients/Benedek', 'Receipts'];

// ago: how long before the server started the mail arrived.
const STUDIO_INBOX = [
  { ago: 14 * MINUTE, group: 'people', unread: true, from: ['Maya Okafor', 'maya@okaforproperty.example'],
    subject: 'Lease renewal: draft terms for the studio',
    body: 'Hi Rowan,\n\nAttached are the draft terms for renewing the studio lease from March. The rent holds for the first year and the break clause moves to month 18.\n\nNo rush before the holidays. If you can come back to me with any changes by Tuesday, I can have the final copy ready for signing that week.\n\nBest,\nMaya',
    attachment: true },
  { ago: 52 * MINUTE, group: 'notifications', unread: true, from: ['Tessellate Billing', 'billing@tessellate.example'],
    subject: 'Your December invoice is ready',
    body: 'Your invoice for December is ready to view in your Tessellate account.\n\nPlan: Studio (3 seats)\nPeriod: 1 to 31 December\n\nNothing is due today. Your plan renews on 1 January.' },
  { ago: 2 * HOUR, group: 'people', unread: true, from: ['Jonas Weller', 'jonas@wellerpress.example'],
    subject: 'Re: Poster proofs, second round',
    body: 'Rowan,\n\nSecond round is on the press table. The teal is much closer now, though the small type on the lower third is filling in slightly.\n\nCould you look at the proofs when you are back in the studio and tell me whether to open up the tracking or go up half a point?\n\nJonas',
    attachment: true },
  { ago: 3 * HOUR, group: 'notifications', unread: false, from: ['Fernhill Print Co.', 'orders@fernhillprint.example'],
    subject: 'Order 48213 has shipped',
    body: 'Good news: order 48213 (250 A2 posters, uncoated) left our workshop this afternoon.\n\nDelivery is expected on Tuesday between 9 and 1. Someone will need to be there to take it in.' },
  { ago: 5 * HOUR, group: 'people', unread: false, from: ['Priya Raman', 'priya.raman@fernmail.example'],
    subject: 'Dinner on the 2nd?',
    body: 'Are you two free on Saturday the 2nd? Thinking of booking the long table at Calloway’s for eight. Let me know by the weekend and I’ll call them.\n\nP x' },
  { ago: 7 * HOUR, group: 'newsletters', unread: true, from: ['The Kerning Letter', 'hello@kerningletter.example'],
    subject: 'Issue 112: Why grids still matter',
    body: 'This week: a short history of the twelve-column grid, three type releases worth a look, and a reader question about setting long tables.\n\nRead time: about nine minutes.' },
  { ago: 9 * HOUR, group: 'people', unread: false, from: ['Arlo Benedek', 'arlo@benedekmarkets.example'],
    subject: 'Quote request: signage for the spring market',
    body: 'Hello Rowan,\n\nWe would like a quote for wayfinding signage for the spring market: twelve stall markers, two entrance boards and a site map.\n\nThe committee meets on the 12th of January, so a rough figure before then would be ideal.\n\nArlo' },
  { ago: 22 * HOUR, group: 'notifications', unread: false, from: ['Harbor Lane Building Office', 'office@harborlanebuilding.example'],
    subject: 'Lift maintenance on Tuesday 29 December',
    body: 'The goods lift will be out of service on Tuesday 29 December from 8 until noon for its annual inspection. Please plan deliveries around it.' },
  { ago: 26 * HOUR, group: 'people', unread: false, from: ['Odile Marchetti', 'odile@marchettischool.example'],
    subject: 'Workshop slides and photo release form',
    body: 'Dear Rowan,\n\nThank you again for agreeing to run the lettering workshop in February. When you have a moment, could you send your slides and sign the attached photo release form?\n\nWarmly,\nOdile',
    attachment: true },
  { ago: 30 * HOUR, group: 'newsletters', unread: false, from: ['Slow Type Weekly', 'post@slowtype.example'],
    subject: 'Five revivals you may have missed',
    body: 'A quiet week for releases, so we went back through the year. Five revivals that deserve more use than they got, with specimens.' },
  { ago: 49 * HOUR, group: 'notifications', unread: false, from: ['Linden Transit', 'no-reply@lindentransit.example'],
    subject: 'Your January pass is ready',
    body: 'Your January travel pass has been added to your card. It is valid from the first tram on 1 January.' },
  { ago: 73 * HOUR, group: 'newsletters', unread: false, from: ['Museum of Small Things', 'members@smallthings.example'],
    subject: 'Members’ preview: the winter exhibition',
    body: 'Members are invited to a preview of “Pocket Atlases” on Thursday 7 January from 6. Booking is not needed; bring your card.' },
];

const PERSONAL_INBOX = [
  { ago: 35 * MINUTE, group: 'people', unread: true, from: ['Imogen Ellery', 'imogen@ellery.example'],
    subject: 'Mum’s birthday: who is bringing what',
    body: 'I’ll do the cake. Can you bring the folding chairs and something sparkling? Tell me by Sunday so I can ask Theo for the rest.' },
  { ago: 4 * HOUR, group: 'notifications', unread: true, from: ['Calloway’s', 'bookings@calloways.example'],
    subject: 'Your table request',
    body: 'Thank you for your request for a table for eight on Saturday 2 January. We will confirm within two days.' },
  { ago: 20 * HOUR, group: 'people', unread: false, from: ['Theo Lindqvist', 'theo@lindqvist.example'],
    subject: 'Bike rack',
    body: 'Still want the roof rack? I can drop it round any evening next week.' },
  { ago: 44 * HOUR, group: 'newsletters', unread: false, from: ['Allotment Notes', 'notes@allotmentnotes.example'],
    subject: 'What to sow in January',
    body: 'Not much, honestly. But broad beans under cover, and it is a good month to plan the beds.' },
];

const STUDIO_ELSEWHERE = {
  Archive: [
    { ago: 6 * 24 * HOUR, group: 'people', unread: false, from: ['Jonas Weller', 'jonas@wellerpress.example'],
      subject: 'Poster proofs, first round', body: 'First round attached. The teal is running cold; I will pull it warmer for the next pass.' },
    { ago: 9 * 24 * HOUR, group: 'people', unread: false, from: ['Maya Okafor', 'maya@okaforproperty.example'],
      subject: 'Studio lease: renewal coming up', body: 'A note that the lease comes up for renewal in March. I will send draft terms before the holidays.' },
  ],
  Receipts: [
    { ago: 31 * 24 * HOUR, group: 'notifications', unread: false, from: ['Tessellate Billing', 'billing@tessellate.example'],
      subject: 'Your November invoice is ready', body: 'Your invoice for November is ready to view in your Tessellate account.' },
  ],
};

let nextRow = 1;

function message(accountId, folder, uid, seed, startedAt) {
  const sent = new Date(startedAt - seed.ago).toISOString();
  const id = nextRow++;
  return {
    id,
    uid,
    folder,
    account_id: accountId,
    message_id: `<fixture-${id}@${seed.from[1].split('@')[1]}>`,
    subject: seed.subject,
    from_name: seed.from[0],
    from_address: seed.from[1],
    to_addresses: [accountId],
    date: sent,
    internal_date: sent,
    flags: seed.unread ? [] : ['Seen'],
    body_text: seed.body,
    body_html: null,
    has_attachments: !!seed.attachment,
    sender_key: null,
    group: seed.group,
  };
}

/** Every fixture mail, dated back from the moment the server started. */
export function buildMail(startedAt) {
  nextRow = 1;
  const mail = [];
  const add = (accountId, folder, seeds) =>
    seeds.forEach((seed, index) => mail.push(message(accountId, folder, 1000 + seeds.length - index, seed, startedAt)));
  add(ACCOUNTS[0].id, 'INBOX', STUDIO_INBOX);
  for (const [folder, seeds] of Object.entries(STUDIO_ELSEWHERE)) add(ACCOUNTS[0].id, folder, seeds);
  add(ACCOUNTS[1].id, 'INBOX', PERSONAL_INBOX);
  return mail;
}

/** A reply that can be made to arrive on a snoozed conversation. */
export function replyTo(original, uid, id, now) {
  const sent = new Date(now).toISOString();
  return {
    ...original,
    id,
    uid,
    folder: 'INBOX',
    message_id: `<fixture-reply-${id}@${original.from_address.split('@')[1]}>`,
    in_reply_to: original.message_id,
    subject: /^re:/i.test(original.subject) ? original.subject : `Re: ${original.subject}`,
    date: sent,
    internal_date: sent,
    flags: [],
    body_text: `One more thing on this, Rowan: could we speak before you decide? I have ten minutes any time this afternoon.\n\n${original.from_name.split(' ')[0]}`,
    has_attachments: false,
  };
}
