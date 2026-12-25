// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The snooze mock-up: a drawing of Local Mail's mail screen that can be pressed.
// Two copies sit side by side, one as the app is today and one with snooze.
// ?v=1 shows the first attempt, which stays close to Spark's picker; the default
// is the refined one. All mail here is made up.

import { fixedPresets, presetsFor, readTyped, resolvedLabel, wakeGroup, wakeLabel } from './mockup-times.js';

const VERSION = new URLSearchParams(location.search).get('v') === '1' ? 1 : 2;
const UNDO_MS = 8000;
const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

const ICONS = {
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  move: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.2 10H20a2 2 0 0 1 1.9 2.5l-1.5 6a2 2 0 0 1-2 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.7.9l.8 1.2a2 2 0 0 0 1.7.9H18a2 2 0 0 1 2 2v2"/>',
  reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  forward: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  bell: '<path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/><path d="M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/>',
  back: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const MAIL = [
  { id: 1, agoMin: 14, unread: true, who: 'Maya Okafor', subject: 'Lease renewal: draft terms for the studio',
    body: 'Hi Rowan,\n\nAttached are the draft terms for renewing the studio lease from March. The rent holds for the first year and the break clause moves to month 18.\n\nNo rush before the holidays. If you can come back to me with any changes by Tuesday, I can have the final copy ready for signing that week.\n\nBest,\nMaya' },
  { id: 2, agoMin: 52, unread: true, who: 'Tessellate Billing', subject: 'Your December invoice is ready',
    body: 'Your invoice for December is ready to view in your Tessellate account.\n\nNothing is due today. Your plan renews on 1 January.' },
  { id: 3, agoMin: 120, unread: true, who: 'Jonas Weller', subject: 'Re: Poster proofs, second round',
    body: 'Rowan,\n\nSecond round is on the press table. Could you look at the proofs when you are back in the studio and tell me whether to open up the tracking or go up half a point?\n\nJonas' },
  { id: 4, agoMin: 180, unread: false, who: 'Fernhill Print Co.', subject: 'Order 48213 has shipped',
    body: 'Order 48213 (250 A2 posters, uncoated) left our workshop this afternoon. Delivery is expected on Tuesday between 9 and 1.' },
  { id: 5, agoMin: 300, unread: false, who: 'Priya Raman', subject: 'Dinner on the 2nd?',
    body: 'Are you two free on Saturday the 2nd? Let me know by the weekend and I’ll call them.\n\nP x' },
  { id: 6, agoMin: 540, unread: false, who: 'Arlo Benedek', subject: 'Quote request: signage for the spring market',
    body: 'Hello Rowan,\n\nWe would like a quote for wayfinding signage for the spring market. The committee meets on the 12th of January, so a rough figure before then would be ideal.\n\nArlo' },
];

function createApp(root, { snooze }) {
  const started = Date.now();
  const state = {
    mail: MAIL.map((mail) => ({ ...mail, time: started - mail.agoMin * 60_000, trashed: false })),
    // id -> { wakeAt, alert, returnedAt, because, seen }
    snoozes: new Map(),
    view: 'inbox',
    open: null,
    picker: null, // { mailId, typed, index, inField }
    notice: null,
    mac: null,
    alert: false,
    arriving: null,
  };
  let noticeTimer;

  const asleep = (mail) => state.snoozes.has(mail.id) && !state.snoozes.get(mail.id).returnedAt;
  const sortTime = (mail) => state.snoozes.get(mail.id)?.returnedAt ?? mail.time;
  const inbox = () => state.mail.filter((mail) => !mail.trashed && !asleep(mail)).sort((a, b) => sortTime(b) - sortTime(a));
  const snoozed = () => state.mail.filter((mail) => !mail.trashed && asleep(mail))
    .sort((a, b) => state.snoozes.get(a.id).wakeAt - state.snoozes.get(b.id).wakeAt);
  // Back from snooze and not opened since.
  const fresh = (mail) => { const one = state.snoozes.get(mail.id); return !!one?.returnedAt && !one.seen; };
  const shown = () => (state.view === 'inbox' ? inbox() : snoozed());
  const openMail = () => shown().find((mail) => mail.id === state.open) ?? null;

  function say(title, detail, undo, show) {
    clearTimeout(noticeTimer);
    state.notice = { title, detail, undo, show };
    noticeTimer = setTimeout(() => { state.notice = null; render(); }, undo || show ? UNDO_MS : 2500);
  }

  // The mail that takes a leaving mail's place in the reader, as the Delete key does it.
  function leave(mail) {
    const list = shown();
    const index = list.findIndex((one) => one.id === mail.id);
    if (state.open === mail.id) state.open = (list[index + 1] ?? list[index - 1])?.id ?? null;
  }

  function rows() {
    const now = new Date();
    if (state.picker?.typed.trim()) {
      const typed = readTyped(state.picker.typed, now);
      return [typed.time ? { label: 'Snooze until', time: typed.time } : { label: typed.problem, bad: true }];
    }
    const list = (VERSION === 1 ? fixedPresets(now) : presetsFor(now)).map((row, index) => ({ ...row, key: VERSION === 2 ? index + 1 : null }));
    const snoozedAlready = state.picker && asleep(state.mail.find((mail) => mail.id === state.picker.mailId));
    if (snoozedAlready) list.push({ label: 'Back to Inbox now', wakeNow: true, key: VERSION === 2 ? 0 : null, sep: true });
    return list;
  }

  function openPicker(mail) {
    if (!snooze || !mail) return;
    state.picker = { mailId: mail.id, typed: '', index: 0, inField: VERSION === 1 };
    render();
  }

  function choose(row) {
    if (!row || row.bad) return;
    const mail = state.mail.find((one) => one.id === state.picker.mailId);
    const earlier = state.snoozes.get(mail.id);
    state.picker = null;
    if (row.wakeNow) return wake(mail, 'asked');
    const wasAsleep = earlier && !earlier.returnedAt;
    if (!wasAsleep) leave(mail);
    state.snoozes.set(mail.id, { wakeAt: row.time.getTime(), alert: state.alert, returnedAt: null });
    say(`${wasAsleep ? 'Snooze changed to' : 'Snoozed until'} ${wakeLabel(row.time, new Date())}`, mail.subject, () => {
      if (earlier) state.snoozes.set(mail.id, earlier);
      else state.snoozes.delete(mail.id);
      if (!wasAsleep && state.view === 'inbox') state.open = mail.id;
      say('Put back', mail.subject);
      render();
    });
    render();
  }

  function wake(mail, because) {
    const snoozeState = state.snoozes.get(mail.id);
    if (!snoozeState || snoozeState.returnedAt) return;
    if (state.view === 'snoozed') leave(mail);
    snoozeState.returnedAt = Date.now();
    snoozeState.because = because;
    state.arriving = mail.id;
    if (because === 'time' && snoozeState.alert) state.mac = { who: mail.who, subject: mail.subject };
    if (because === 'asked') say('Back in the Inbox', mail.subject);
    else if (VERSION === 2) say(because === 'reply' ? 'Back early: a reply arrived' : 'Back from snooze', mail.subject, null, () => { state.view = 'inbox'; state.open = mail.id; snoozeState.seen = true; render(); });
    setTimeout(() => { state.arriving = null; state.mac = null; render(); }, 5000);
    render();
  }

  function trash(mail) {
    leave(mail);
    mail.trashed = true;
    say('Deleted', mail.subject, () => { mail.trashed = false; state.open = mail.id; say('Put back', mail.subject); render(); });
    render();
  }

  // ---- drawing ------------------------------------------------------------

  function whenCell(mail) {
    const now = new Date();
    const snoozeState = state.snoozes.get(mail.id);
    if (snoozeState && !snoozeState.returnedAt) {
      const wakeAt = new Date(snoozeState.wakeAt);
      // Under a "Today" or "Tomorrow" heading the day is already said.
      const underDay = VERSION === 2 && ['Today', 'Tomorrow'].includes(wakeGroup(wakeAt, now));
      return `<span class="when wake" title="Back ${esc(wakeLabel(wakeAt, now))}. Received ${TIME.format(mail.time)}.">${icon('clock')}${esc(underDay ? TIME.format(wakeAt) : wakeLabel(wakeAt, now))}</span>`;
    }
    if (snoozeState?.returnedAt) {
      const label = VERSION === 1 ? 'Snoozed' : snoozeState.because === 'reply' ? 'Back early' : 'Back';
      return `<span class="when back ${snoozeState.seen ? 'quiet' : ''}" title="Was snoozed until ${esc(wakeLabel(new Date(snoozeState.wakeAt), now))}. Received ${TIME.format(mail.time)}.">${icon('clock')}${snoozeState.seen && VERSION === 2 ? '' : `${label} `}${TIME.format(snoozeState.returnedAt)}</span>`;
    }
    return `<span class="when">${TIME.format(mail.time)}</span>`;
  }

  function row(mail) {
    const tools = [
      snooze ? `<button class="snooze" data-do="pick" data-id="${mail.id}" title="${asleep(mail) ? 'Change snooze' : 'Snooze'} (S)">${icon('clock')}</button>` : '',
      snooze && asleep(mail) && VERSION === 2 ? `<button class="move" data-do="wake" data-id="${mail.id}" title="Back to Inbox now">${icon('back')}</button>` : '',
      state.view === 'inbox' ? `<button class="move" title="Move to folder">${icon('move')}</button>` : '',
      `<button class="trash" data-do="trash" data-id="${mail.id}" title="Delete email">${icon('trash')}</button>`,
    ].join('');
    return `<div class="row ${mail.id === state.open ? 'on' : ''} ${mail.id === state.arriving ? 'arriving' : ''}" data-do="open" data-id="${mail.id}">
      <div class="line">${VERSION === 2 && fresh(mail) ? '<span class="dot back" title="Back from snooze"></span>' : mail.unread ? '<span class="dot"></span>' : ''}<span class="who">${esc(mail.who)}</span>${whenCell(mail)}</div>
      <div class="line"><span class="subject">${esc(mail.subject)}</span><span class="tools">${tools}</span></div>
      <div class="preview">${esc(mail.body.replace(/\s+/g, ' '))}</div></div>`;
  }

  function listPane() {
    const list = shown();
    const count = snoozed().length;
    let body;
    if (state.view === 'inbox') body = list.map(row).join('');
    else if (list.length === 0) body = `<div class="empty"><b>Nothing snoozed</b>Press <kbd>S</kbd> on a mail in the Inbox to put it away until you are ready. It comes back to the top of the Inbox on its own.</div>`;
    else if (VERSION === 1) body = list.map(row).join('');
    else {
      let group = '';
      body = list.map((mail) => {
        const name = wakeGroup(new Date(state.snoozes.get(mail.id).wakeAt), new Date());
        const heading = name === group ? '' : `<div class="group">${name}</div>`;
        group = name;
        return heading + row(mail);
      }).join('');
    }
    const bar = state.view === 'inbox'
      ? `<div class="switch"><span class="on">Classic</span><span>Focus</span></div>${snooze && VERSION === 2 && count ? `<button class="chip" data-do="view" data-view="snoozed" title="Show snoozed mail (Shift+S)">${icon('clock')}${count}</button>` : ''}`
      : `<b>Snoozed</b>${VERSION === 1 ? '<span class="muted">soonest first</span>' : ''}${VERSION === 2 ? `<button class="chip" data-do="view" data-view="inbox" style="color:inherit;background:hsl(var(--muted))">${icon('inbox')}Inbox</button>` : ''}`;
    return `<div class="list"><div class="bar">${bar}</div><div class="rows">${body}</div></div>`;
  }

  function tree() {
    const count = snoozed().length;
    const unread = inbox().filter((mail) => mail.unread || (VERSION === 2 && fresh(mail))).length;
    const folder = (name) => `<button>${icon('folder')}${name}</button>`;
    const snoozedRow = snooze
      ? `<button class="snoozed ${VERSION === 2 ? 'child' : ''} ${state.view === 'snoozed' ? 'on' : ''}" data-do="view" data-view="snoozed">${icon('clock')}Snoozed${count ? `<span class="count">${count}</span>` : ''}</button>` : '';
    return `<nav class="tree"><button class="${state.view === 'inbox' ? 'on' : ''}" data-do="view" data-view="inbox">${icon('inbox')}Inbox<span class="count">${unread || ''}</span></button>
      ${VERSION === 2 ? snoozedRow : ''}${folder('Drafts')}${folder('Sent')}${folder('Archive')}${VERSION === 1 ? snoozedRow : ''}${folder('Junk')}${folder('Trash')}${folder('Clients')}${folder('Receipts')}</nav>`;
  }

  function reader() {
    const mail = openMail();
    if (!mail) return `<div class="reader"><div class="nothing"><div>${icon('mail')}<p><b>Select a message to read</b></p></div></div>${overlays()}</div>`;
    const snoozeState = state.snoozes.get(mail.id);
    const now = new Date();
    let banner = '';
    if (snoozeState && !snoozeState.returnedAt) {
      banner = `<div class="banner">${icon('clock')}Snoozed until ${esc(wakeLabel(new Date(snoozeState.wakeAt), now))}${snoozeState.alert ? ' · you’ll be notified' : ''}
        <button class="first" data-do="pick" data-id="${mail.id}">Change</button><button data-do="wake" data-id="${mail.id}">Back to Inbox now</button></div>`;
    } else if (snoozeState && VERSION === 2) {
      banner = `<div class="banner">${icon('clock')}${snoozeState.because === 'reply' ? 'Back early: a reply arrived on this conversation.' : snoozeState.because === 'asked' ? 'You brought this back from Snoozed.' : `Back from snooze. You put this away until ${esc(wakeLabel(new Date(snoozeState.wakeAt), now))}.`}
        <button class="first" data-do="pick" data-id="${mail.id}">Snooze again</button></div>`;
    }
    return `<div class="reader"><div class="readertools"><button>${icon('reply')}Reply</button><button>${icon('forward')}Forward</button>
      ${snooze ? `<button class="new" data-do="pick" data-id="${mail.id}" title="Snooze (S)">${icon('clock')}Snooze</button>` : ''}</div>
      ${banner}<div class="message"><h3>${esc(mail.subject)}</h3><span class="muted">${esc(mail.who)}</span><pre>${esc(mail.body)}</pre></div>${overlays()}</div>`;
  }

  function picker() {
    if (!state.picker) return '';
    const mail = state.mail.find((one) => one.id === state.picker.mailId);
    const now = new Date();
    const list = rows();
    const already = asleep(mail);
    const items = list.map((item, index) => `<li class="${index === state.picker.index && !item.bad ? 'on' : ''} ${item.bad ? 'bad' : ''} ${item.sep ? 'sep' : ''}" data-do="choose" data-index="${index}">
      ${VERSION === 2 ? `<span class="key">${item.key ?? ''}</span>` : icon(item.wakeNow ? 'back' : 'clock')}${esc(item.label)}${item.time ? `<span class="at">${esc(resolvedLabel(item.time, now))}</span>` : ''}</li>`).join('');
    const title = already ? `Snoozed until ${esc(wakeLabel(new Date(state.snoozes.get(mail.id).wakeAt), now))}` : 'Snooze until…';
    const field = `<div class="field"><input data-typed placeholder="${VERSION === 1 ? 'mon, jan 15 or fri 3pm' : 'Type a time: fri 3pm, in 2 hours, jan 15'}" value="${esc(state.picker.typed)}">
      ${VERSION === 1 ? `<select data-alert><option value="">Without alert</option><option value="1" ${state.alert ? 'selected' : ''}>With alert</option></select>` : ''}</div>`;
    const footer = VERSION === 1 ? '' : `<footer><button class="bell ${state.alert ? 'on' : ''}" data-do="alert" aria-pressed="${state.alert}" title="${state.alert ? 'A Mac notification will say when it is back. Press to turn off.' : 'Comes back quietly. Press for a Mac notification as well.'}">${icon('bell')}Notify me</button>
      <span class="hint">${state.picker.inField ? '<kbd>↵</kbd> snooze · <kbd>↓</kbd> presets' : '<kbd>1</kbd>–<kbd>9</kbd> pick · <kbd>Tab</kbd> type'} · <kbd>Esc</kbd></span></footer>`;
    return `${VERSION === 1 ? '<div class="scrim" data-do="closepicker"></div>' : ''}<div class="picker ${VERSION === 1 ? 'centre' : 'byreader'}" role="dialog" aria-label="Snooze">
      <header>${icon('clock')}${VERSION === 1 ? 'Snooze' : title}</header>${VERSION === 2 ? `<div class="about">${esc(mail.who)} · ${esc(mail.subject)}</div>` : ''}${field}<ul>${items}</ul>${footer}</div>`;
  }

  function overlays() {
    const notice = state.notice ? `<div class="notice"><div><b>${esc(state.notice.title)}</b><span>${esc(state.notice.detail)}</span></div>${state.notice.undo ? '<button data-do="undo">Undo</button>' : ''}${state.notice.show ? '<button data-do="show">Show</button>' : ''}</div>` : '';
    const mac = state.mac ? `<div class="mac"><div class="icon">${icon('mail')}</div><div><b>Back from snooze</b>${esc(state.mac.who)}<br><span class="muted">${esc(state.mac.subject)}</span></div></div>` : '';
    return notice + mac;
  }

  function render() {
    const typing = document.activeElement?.matches?.('[data-typed]') && root.contains(document.activeElement);
    root.innerHTML = tree() + listPane() + reader() + (VERSION === 1 ? picker() : '');
    if (VERSION === 2 && state.picker) root.insertAdjacentHTML('beforeend', picker());
    // The field the keyboard was in is gone once the picker closes: the window takes the keys back.
    if (typing && !state.picker) root.focus({ preventScroll: true });
    const input = root.querySelector('[data-typed]');
    if (input && (state.picker.inField || typing)) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }

  // ---- presses ------------------------------------------------------------

  root.addEventListener('click', (event) => {
    const target = event.target.closest('[data-do]');
    root.classList.add('keys');
    if (!target) return;
    const mail = state.mail.find((one) => one.id === Number(target.dataset.id));
    const action = target.dataset.do;
    if (action === 'open') {
      state.open = mail.id;
      const snoozeState = state.snoozes.get(mail.id);
      if (snoozeState?.returnedAt) snoozeState.seen = true;
      mail.unread = false;
    } else if (action === 'view') { state.view = target.dataset.view; state.open = null; }
    else if (action === 'pick') { event.stopPropagation(); return openPicker(mail); }
    else if (action === 'wake') { event.stopPropagation(); return wake(mail, 'asked'); }
    else if (action === 'trash') { event.stopPropagation(); return trash(mail); }
    else if (action === 'choose') return choose(rows()[Number(target.dataset.index)]);
    else if (action === 'closepicker') state.picker = null;
    else if (action === 'alert') state.alert = !state.alert;
    else if (action === 'undo') { const undo = state.notice.undo; state.notice = null; undo(); return; }
    else if (action === 'show') { const show = state.notice.show; state.notice = null; show(); return; }
    render();
  });

  root.addEventListener('input', (event) => {
    if (!event.target.matches('[data-typed]')) return;
    state.picker.typed = event.target.value;
    state.picker.index = 0;
    state.picker.inField = true;
    render();
  });
  root.addEventListener('change', (event) => {
    if (event.target.matches('[data-alert]')) state.alert = event.target.value === '1';
  });

  function pickerKey(event) {
    const list = rows();
    const picker = state.picker;
    const typingKey = event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (event.key === 'Escape') state.picker = null;
    else if (event.key === 'ArrowDown') { picker.index = Math.min(picker.index + 1, list.length - 1); if (VERSION === 2 && !picker.typed) picker.inField = false; }
    else if (event.key === 'ArrowUp') {
      if (VERSION === 2 && picker.index === 0) picker.inField = true;
      picker.index = Math.max(picker.index - 1, 0);
    } else if (event.key === 'Enter') return void choose(list[picker.index]);
    else if (VERSION === 2 && event.key === 'Tab') picker.inField = !picker.inField;
    else if (VERSION === 2 && !picker.inField && event.key.toLowerCase() === 's' && !event.shiftKey) state.picker = null;
    else if (VERSION === 2 && !picker.inField && /^\d$/.test(event.key)) return void choose(list.find((item) => item.key === Number(event.key)));
    else if (VERSION === 2 && !picker.inField && typingKey && event.key !== ' ') { picker.inField = true; picker.typed = event.key; picker.index = 0; }
    else return; // a key typed into the field is the field's own
    event.preventDefault();
    render();
    if (!state.picker) root.focus();
  }

  root.addEventListener('keydown', (event) => {
    if (state.picker) return pickerKey(event);
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    const list = shown();
    const index = list.findIndex((mail) => mail.id === state.open);
    if (event.key.toLowerCase() === 's' && event.shiftKey && snooze && VERSION === 2) { state.view = state.view === 'inbox' ? 'snoozed' : 'inbox'; state.open = null; }
    else if (event.key.toLowerCase() === 's') { event.preventDefault(); return openPicker(openMail()); } // or the S lands in the field
    else if (event.key === 'ArrowDown') state.open = (list[index + 1] ?? list[Math.max(index, 0)])?.id ?? null;
    else if (event.key === 'ArrowUp') state.open = (list[Math.max(index - 1, 0)])?.id ?? null;
    else if ((event.key === 'Backspace' || event.key === 'Delete') && openMail()) return trash(openMail());
    else return;
    event.preventDefault();
    render();
  });
  root.addEventListener('focus', () => root.classList.add('keys'));
  root.addEventListener('blur', () => { if (!root.contains(document.activeElement)) root.classList.remove('keys'); }, true);

  render();
  return {
    // What the buttons under the mock-up can make happen.
    skipToWake() {
      const next = snoozed()[0];
      if (next) wake(next, 'time');
    },
    replyArrives() {
      const next = snoozed()[0];
      if (!next) return;
      wake(next, 'reply');
      state.mail.push({ id: Date.now(), time: Date.now() + 1, unread: true, trashed: false, who: next.who,
        subject: /^re:/i.test(next.subject) ? next.subject : `Re: ${next.subject}`,
        body: 'One more thing on this, Rowan: could we speak before you decide? I have ten minutes any time this afternoon.' });
      render();
    },
  };
}

document.querySelectorAll('.versions a').forEach((link) => link.classList.toggle('on', Number(link.dataset.v) === VERSION));
document.querySelectorAll('[data-only]').forEach((element) => { element.hidden = Number(element.dataset.only) !== VERSION; });
createApp(document.getElementById('before'), { snooze: false });
const after = createApp(document.getElementById('after'), { snooze: true });
document.getElementById('skip').addEventListener('click', () => after.skipToWake());
document.getElementById('reply').addEventListener('click', () => after.replyArrives());

// Each window is drawn 620 wide and scaled to its column, so the two stay side by side.
const DRAWN_WIDTH = 620;
function fit() {
  document.querySelectorAll('.app').forEach((app) => { app.style.zoom = Math.min(1.25, app.parentElement.clientWidth / DRAWN_WIDTH); });
}
addEventListener('resize', fit);
fit();
document.getElementById('after').focus({ preventScroll: true });
