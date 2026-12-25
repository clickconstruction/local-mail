// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// When a snooze ends: the presets the picker offers for "now", and what a typed
// time means. Pure functions of the clock, so the mock-up and the spike agree.

export const HABITS = {
  morningHour: 9,
  eveningHour: 18,
  laterTodayHours: 3,
  // "Later today" is only offered when it lands inside the working day.
  dayStartsHour: 8,
  dayEndsHour: 22,
  // Before this hour the night still belongs to yesterday: 9 AM is "this morning".
  smallHoursEnd: 5,
  weekStartsOn: 1, // Monday
  weekendStartsOn: 6, // Saturday
};

const DAY_MS = 86_400_000;
// Past this many days ahead a date needs its year said.
const YEAR_SHOWN_AFTER_DAYS = 300;
const UNREADABLE = 'Try “fri 3pm”, “in 2 hours” or “jan 15”';

function at(day, hour, minute = 0) {
  const time = new Date(day);
  time.setHours(hour, minute, 0, 0);
  return time;
}
function daysLater(day, days) {
  const time = new Date(day);
  time.setDate(time.getDate() + days);
  return time;
}
// The next day of the week after today (never today itself).
function nextWeekday(now, weekday) {
  const ahead = (weekday - now.getDay() + 7) % 7 || 7;
  return daysLater(now, ahead);
}

/** The Spark-like list of the first mock-up: always the same rows. */
export function fixedPresets(now, habits = HABITS) {
  const tomorrow = daysLater(now, 1);
  return [
    { label: 'Later today', time: new Date(now.getTime() + habits.laterTodayHours * 3_600_000) },
    { label: 'Tomorrow', time: at(tomorrow, habits.morningHour) },
    { label: 'Tomorrow evening', time: at(tomorrow, habits.eveningHour) },
    { label: 'This weekend', time: at(nextWeekday(now, habits.weekendStartsOn), habits.morningHour) },
    { label: 'Next week', time: at(nextWeekday(now, habits.weekStartsOn), habits.morningHour) },
    { label: 'In a month', time: at(daysLater(now, 30), habits.morningHour) },
  ];
}

/** The presets that make sense right now, each ending at a different time. */
export function presetsFor(now, habits = HABITS) {
  const rows = [];
  const tomorrow = daysLater(now, 1);
  const hour = now.getHours();
  if (hour < habits.smallHoursEnd) rows.push({ label: 'This morning', time: at(now, habits.morningHour) });
  const later = new Date(Math.ceil((now.getTime() + habits.laterTodayHours * 3_600_000) / 1_800_000) * 1_800_000);
  if (later.getDate() === now.getDate() && later.getHours() >= habits.dayStartsHour && later.getHours() < habits.dayEndsHour) {
    rows.push({ label: 'Later today', time: later });
  }
  if (hour < habits.eveningHour - 2) rows.push({ label: 'This evening', time: at(now, habits.eveningHour) });
  rows.push({ label: 'Tomorrow', time: at(tomorrow, habits.morningHour) });
  rows.push({ label: 'Tomorrow evening', time: at(tomorrow, habits.eveningHour) });
  const weekend = [0, 6].includes(now.getDay());
  if (!weekend) rows.push({ label: 'This weekend', time: at(nextWeekday(now, habits.weekendStartsOn), habits.morningHour) });
  rows.push({ label: 'Next week', time: at(nextWeekday(now, habits.weekStartsOn), habits.morningHour) });
  const month = new Date(now);
  month.setMonth(month.getMonth() + 1);
  rows.push({ label: 'In a month', time: at(month, habits.morningHour) });
  // Two names for one moment (Friday's "Tomorrow" and "This weekend") show once.
  const seen = new Set();
  return rows.filter((row) => row.time > now && !seen.has(row.time.getTime()) && seen.add(row.time.getTime()));
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const UNITS = { m: 60_000, min: 60_000, mins: 60_000, minute: 60_000, minutes: 60_000, h: 3_600_000, hr: 3_600_000, hrs: 3_600_000, hour: 3_600_000, hours: 3_600_000,
  d: DAY_MS, day: DAY_MS, days: DAY_MS, w: 7 * DAY_MS, week: 7 * DAY_MS, weeks: 7 * DAY_MS };

// "3pm", "3:30 pm", "15:30", "noon". A bare "3" is a day of the month, not a time.
function readTime(words) {
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word === 'noon') return { hour: 12, minute: 0, used: [i] };
    if (word === 'midnight') return { hour: 0, minute: 0, used: [i] };
    const match = /^(\d{1,2})(?::(\d{2}))?(am|pm|a|p)?$/.exec(word);
    if (!match) continue;
    let half = match[3];
    const used = [i];
    if (!half && /^(am|pm|a|p)$/.test(words[i + 1] ?? '')) {
      half = words[i + 1];
      used.push(i + 1);
    }
    if (!half && match[2] === undefined) continue;
    let hour = Number(match[1]);
    const minute = Number(match[2] ?? 0);
    if (half) {
      if (hour < 1 || hour > 12) return null;
      hour = (hour % 12) + (half.startsWith('p') ? 12 : 0);
    }
    if (hour > 23 || minute > 59) return null;
    return { hour, minute, used };
  }
  return undefined;
}

function readDay(words, now, habits) {
  const text = words.join(' ');
  if (!text) return undefined;
  if (text === 'today') return { day: now };
  if (text === 'tonight' || text === 'this evening') return { day: now, hour: habits.eveningHour };
  if (/^(tomorrow|tmrw|tom)$/.test(text)) return { day: daysLater(now, 1) };
  if (text === 'next week') return { day: nextWeekday(now, habits.weekStartsOn) };
  if (/^(this )?weekend$/.test(text)) return { day: nextWeekday(now, habits.weekendStartsOn) };
  if (text === 'next month') {
    const month = new Date(now);
    month.setMonth(month.getMonth() + 1);
    return { day: month };
  }
  const weekday = /^(?:(next|this) )?([a-z]{3,9})$/.exec(text);
  if (weekday) {
    const index = WEEKDAYS.findIndex((name) => name.startsWith(weekday[2]));
    // Today's own name means today while the time asked for is still ahead ("fri 3pm" on Friday morning).
    if (index !== -1) return { day: nextWeekday(now, index), orToday: index === now.getDay() && weekday[1] !== 'next' };
  }
  // "jan 15", "15 jan", "january 15 2027"
  const named = /^(?:([a-z]{3,9}) (\d{1,2})|(\d{1,2}) ([a-z]{3,9}))(?: (\d{4}))?$/.exec(text);
  if (named) {
    const month = MONTHS.findIndex((name) => name.startsWith(named[1] ?? named[4]));
    const date = Number(named[2] ?? named[3]);
    if (month === -1 || date < 1 || date > 31) return null;
    const day = new Date(named[5] ? Number(named[5]) : now.getFullYear(), month, date);
    // A month and day already behind us mean next year's.
    if (!named[5] && at(day, 23, 59) < now) day.setFullYear(day.getFullYear() + 1);
    return day.getMonth() === month ? { day } : null;
  }
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) return { day: new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])) };
  return null;
}

/**
 * What a typed time means, or why it means nothing: { time } or { problem }.
 * An empty field is neither (undefined).
 */
export function readTyped(typed, now, habits = HABITS) {
  const words = typed.toLowerCase().replace(/[,.]/g, ' ').replace(/\bat\b/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return undefined;
  const within = /^in (\d{1,3}) ?([a-z]+)$/.exec(words.join(' '));
  if (within) {
    if (within[2].startsWith('month')) {
      const month = new Date(now);
      month.setMonth(month.getMonth() + Number(within[1]));
      return { time: at(month, habits.morningHour) };
    }
    const unit = UNITS[within[2]];
    if (!unit) return { problem: UNREADABLE };
    const time = new Date(now.getTime() + Number(within[1]) * unit);
    // "In 3 days" is a morning three days on; "in 3 hours" is to the minute.
    return { time: unit >= DAY_MS ? at(time, habits.morningHour) : time };
  }
  const clock = readTime(words);
  if (clock === null) return { problem: UNREADABLE };
  const rest = words.filter((_, index) => !clock?.used.includes(index));
  const day = readDay(rest, now, habits);
  if (day === null || (day === undefined && !clock)) return { problem: UNREADABLE };
  let time;
  if (day) {
    const hour = clock?.hour ?? day.hour ?? habits.morningHour;
    time = at(day.day, hour, clock?.minute ?? 0);
    if (day.orToday && at(now, hour, clock?.minute ?? 0) > now) time = at(now, hour, clock?.minute ?? 0);
  } else {
    // A time alone is today's, or tomorrow's once today's has passed.
    time = at(now, clock.hour, clock.minute);
    if (time <= now) time = daysLater(time, 1);
  }
  return time > now ? { time } : { problem: 'That time has passed' };
}

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const DATE = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const DATE_YEAR = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

function daysApart(from, to) {
  return Math.round((at(to, 0) - at(from, 0)) / DAY_MS);
}

/** Beside a preset: always the day and the time, "Sat 9:00 AM" or "Mon, Jan 25, 9:00 AM". */
export function resolvedLabel(time, now) {
  const days = daysApart(now, time);
  if (days < 7) return `${WEEKDAY.format(time)} ${TIME.format(time)}`;
  return `${days < YEAR_SHOWN_AFTER_DAYS ? DATE.format(time) : DATE_YEAR.format(time)}, ${TIME.format(time)}`;
}

/** In a sentence or on a row: "today 6:00 PM", "tomorrow 9:00 AM", "Mon 9:00 AM", "Mon, Jan 25, 9:00 AM". */
export function wakeLabel(time, now) {
  const days = daysApart(now, time);
  if (days === 0) return `today ${TIME.format(time)}`;
  if (days === 1) return `tomorrow ${TIME.format(time)}`;
  if (days === -1) return `yesterday ${TIME.format(time)}`;
  return resolvedLabel(time, now);
}

/** The heading a mail sits under in the Snoozed list. */
export function wakeGroup(time, now) {
  const days = daysApart(now, time);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 7) return 'This week';
  return 'Later';
}
