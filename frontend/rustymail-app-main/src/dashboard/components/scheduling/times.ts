// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
export function localInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
    'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

export function validateTime(input: string, now = Date.now()) {
  const date = new Date(input);
  if (!Number.isFinite(date.getTime()) || localInput(date) !== input) return 'Choose a valid local date and time.';
  if (date.getTime() <= now) return 'Choose a time in the future.';
  if (date.getTime() > now + 366 * 86400000) return 'Choose a time within 366 days.';
  return '';
}

export function presets(now: Date) {
  const next = new Date(now.getTime() + 3600000);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const monday = new Date(tomorrow);
  monday.setDate(monday.getDate() + (8 - monday.getDay()) % 7);
  const options = [
    { label: 'In an hour', at: localInput(next) },
    { label: 'Tomorrow morning', at: localInput(tomorrow) },
  ];
  if (+monday !== +tomorrow) options.push({ label: 'Monday morning', at: localInput(monday) });
  return options;
}

export function displayTime(at: number | string) {
  return new Date(at).toLocaleString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
}
