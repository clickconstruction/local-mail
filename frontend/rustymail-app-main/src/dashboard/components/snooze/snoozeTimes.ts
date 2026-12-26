// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// When a snooze ends: the presets the picker offers for "now", what a typed time
// means, and how a wake time is said. Pure functions of the clock.

/** The hours a person's day turns on. A finished feature would read these from Settings. */
export interface SnoozeHabits {
  morningHour: number;
  eveningHour: number;
  laterTodayHours: number;
  /** "Later today" is only offered when it lands inside the working day. */
  dayStartsHour: number;
  dayEndsHour: number;
  /** Before this hour the night still belongs to yesterday: 9 AM is "this morning". */
  smallHoursEnd: number;
  /** 0 is Sunday. */
  weekStartsOn: number;
  weekendStartsOn: number;
}

export const DEFAULT_HABITS: SnoozeHabits = {
  morningHour: 9,
  eveningHour: 18,
  laterTodayHours: 3,
  dayStartsHour: 8,
  dayEndsHour: 22,
  smallHoursEnd: 5,
  weekStartsOn: 1,
  weekendStartsOn: 6,
};

export interface Preset {
  label: string;
  time: Date;
}

/** What a typed time means, or why it means nothing. */
export type Typed = { time: Date; problem?: undefined } | { problem: string; time?: undefined };

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
// "Later today" lands on the hour or the half hour.
const LATER_TODAY_STEP_MS = 30 * MINUTE_MS;
// How far ahead "tonight" may be before "This evening" is worth offering.
const EVENING_LEAD_HOURS = 2;
// Past this many days ahead a date needs its year said.
const YEAR_SHOWN_AFTER_DAYS = 300;
const DAYS_IN_WEEK = 7;
const UNREADABLE = 'Try “fri 3pm”, “in 2 hours” or “jan 15”';
const PASSED = 'That time has passed';

function at(day: Date, hour: number, minute = 0): Date {
  const time = new Date(day);
  time.setHours(hour, minute, 0, 0);
  return time;
}
function daysLater(day: Date, days: number): Date {
  const time = new Date(day);
  time.setDate(time.getDate() + days);
  return time;
}
function monthsLater(day: Date, months: number): Date {
  const time = new Date(day);
  time.setMonth(time.getMonth() + months);
  return time;
}
// The next day of the week after today (never today itself).
function nextWeekday(now: Date, weekday: number): Date {
  const ahead = (weekday - now.getDay() + DAYS_IN_WEEK) % DAYS_IN_WEEK || DAYS_IN_WEEK;
  return daysLater(now, ahead);
}

/** The presets that make sense right now, each ending at a different time. */
export function presetsFor(now: Date, habits: SnoozeHabits = DEFAULT_HABITS): Preset[] {
  const rows: Preset[] = [];
  const tomorrow = daysLater(now, 1);
  const hour = now.getHours();
  if (hour < habits.smallHoursEnd) rows.push({ label: 'This morning', time: at(now, habits.morningHour) });
  const later = new Date(Math.ceil((now.getTime() + habits.laterTodayHours * HOUR_MS) / LATER_TODAY_STEP_MS) * LATER_TODAY_STEP_MS);
  if (later.getDate() === now.getDate() && later.getHours() >= habits.dayStartsHour && later.getHours() < habits.dayEndsHour) {
    rows.push({ label: 'Later today', time: later });
  }
  if (hour < habits.eveningHour - EVENING_LEAD_HOURS) rows.push({ label: 'This evening', time: at(now, habits.eveningHour) });
  rows.push({ label: 'Tomorrow', time: at(tomorrow, habits.morningHour) });
  rows.push({ label: 'Tomorrow evening', time: at(tomorrow, habits.eveningHour) });
  const weekend = now.getDay() === habits.weekendStartsOn || now.getDay() === (habits.weekendStartsOn + 1) % DAYS_IN_WEEK;
  if (!weekend) rows.push({ label: 'This weekend', time: at(nextWeekday(now, habits.weekendStartsOn), habits.morningHour) });
  rows.push({ label: 'Next week', time: at(nextWeekday(now, habits.weekStartsOn), habits.morningHour) });
  rows.push({ label: 'In a month', time: at(monthsLater(now, 1), habits.morningHour) });
  // Two names for one moment (Friday's "Tomorrow" and "This weekend") show once.
  const seen = new Set<number>();
  return rows.filter((row) => {
    if (row.time <= now || seen.has(row.time.getTime())) return false;
    seen.add(row.time.getTime());
    return true;
  });
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const UNITS: Record<string, number> = {
  m: MINUTE_MS, min: MINUTE_MS, mins: MINUTE_MS, minute: MINUTE_MS, minutes: MINUTE_MS,
  h: HOUR_MS, hr: HOUR_MS, hrs: HOUR_MS, hour: HOUR_MS, hours: HOUR_MS,
  d: DAY_MS, day: DAY_MS, days: DAY_MS,
  w: DAYS_IN_WEEK * DAY_MS, week: DAYS_IN_WEEK * DAY_MS, weeks: DAYS_IN_WEEK * DAY_MS,
};

interface Clock { hour: number; minute: number; used: number[] }
interface Day { day: Date; hour?: number; orToday?: boolean }

// "3pm", "3:30 pm", "15:30", "noon". A bare "3" is a day of the month, not a time.
// undefined: no time was typed. null: one was, and it is not a time.
function readClock(words: string[]): Clock | null | undefined {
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

// undefined: no day was typed. null: something was, and it is not a day.
function readDay(typedWords: string[], now: Date, habits: SnoozeHabits): Day | null | undefined {
  // "mon, jan 18": the date says which day, so the weekday before it adds nothing.
  const leadsWithWeekday = typedWords.length > 2 && WEEKDAYS.some((name) => typedWords[0].length >= 3 && name.startsWith(typedWords[0]));
  const text = (leadsWithWeekday ? typedWords.slice(1) : typedWords).join(' ');
  if (!text) return undefined;
  if (text === 'today') return { day: now };
  if (text === 'tonight' || text === 'this evening') return { day: now, hour: habits.eveningHour };
  if (/^(tomorrow|tmrw|tom)$/.test(text)) return { day: daysLater(now, 1) };
  if (text === 'next week') return { day: nextWeekday(now, habits.weekStartsOn) };
  if (/^(this )?weekend$/.test(text)) return { day: nextWeekday(now, habits.weekendStartsOn) };
  if (text === 'next month') return { day: monthsLater(now, 1) };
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

// "in 2 hours", "in 3 days", "in 1 month"
function readWithin(text: string, now: Date, habits: SnoozeHabits): Typed | undefined {
  const within = /^in (\d{1,3}) ?([a-z]+)$/.exec(text);
  if (!within) return undefined;
  if (within[2].startsWith('month')) return { time: at(monthsLater(now, Number(within[1])), habits.morningHour) };
  const unit = UNITS[within[2]];
  if (!unit) return { problem: UNREADABLE };
  const time = new Date(now.getTime() + Number(within[1]) * unit);
  // "In 3 days" is a morning three days on; "in 3 hours" is to the minute.
  return { time: unit >= DAY_MS ? at(time, habits.morningHour) : time };
}

/** What a typed time means. An empty field means nothing was asked (undefined). */
export function readTyped(typed: string, now: Date, habits: SnoozeHabits = DEFAULT_HABITS): Typed | undefined {
  const words = typed.toLowerCase().replace(/[,.]/g, ' ').replace(/\bat\b/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return undefined;
  const within = readWithin(words.join(' '), now, habits);
  if (within) return within;
  const clock = readClock(words);
  if (clock === null) return { problem: UNREADABLE };
  const day = readDay(words.filter((_, index) => !clock?.used.includes(index)), now, habits);
  if (day === null || (!day && !clock)) return { problem: UNREADABLE };
  let time: Date;
  if (day) {
    const hour = clock?.hour ?? day.hour ?? habits.morningHour;
    const minute = clock?.minute ?? 0;
    time = day.orToday && at(now, hour, minute) > now ? at(now, hour, minute) : at(day.day, hour, minute);
  } else {
    // A time alone is today's, or tomorrow's once today's has passed.
    time = at(now, clock!.hour, clock!.minute);
    if (time <= now) time = daysLater(time, 1);
  }
  return time > now ? { time } : { problem: PASSED };
}

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const DATE = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const DATE_YEAR = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

function daysApart(from: Date, to: Date): number {
  return Math.round((at(to, 0).getTime() - at(from, 0).getTime()) / DAY_MS);
}

/** "9:00 AM" */
export function timeLabel(time: Date): string {
  return TIME.format(time);
}

/** Beside a preset: always the day and the time, "Sat 9:00 AM" or "Mon, Jan 25, 9:00 AM". */
export function resolvedLabel(time: Date, now: Date): string {
  const days = daysApart(now, time);
  if (days >= 0 && days < DAYS_IN_WEEK) return `${WEEKDAY.format(time)} ${TIME.format(time)}`;
  return `${Math.abs(days) < YEAR_SHOWN_AFTER_DAYS ? DATE.format(time) : DATE_YEAR.format(time)}, ${TIME.format(time)}`;
}

/** In a sentence or on a row: "today 6:00 PM", "tomorrow 9:00 AM", "Mon 9:00 AM", "Mon, Jan 25, 9:00 AM". */
export function wakeLabel(time: Date, now: Date): string {
  const days = daysApart(now, time);
  if (days === 0) return `today ${TIME.format(time)}`;
  if (days === 1) return `tomorrow ${TIME.format(time)}`;
  if (days === -1) return `yesterday ${TIME.format(time)}`;
  return resolvedLabel(time, now);
}

export type WakeGroup = 'Today' | 'Tomorrow' | 'This week' | 'Later';

/** The heading a mail sits under in the Snoozed list. */
export function wakeGroup(time: Date, now: Date): WakeGroup {
  const days = daysApart(now, time);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < DAYS_IN_WEEK) return 'This week';
  return 'Later';
}
