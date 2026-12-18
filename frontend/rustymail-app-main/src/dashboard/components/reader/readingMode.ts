// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// How much of a mail the reader shows when it opens. The mode is the starting
// point for every mail; Show images and HTML still step one mail up at a time.

export type ReadingMode = 'full' | 'safe' | 'very-safe';

export const DEFAULT_READING_MODE: ReadingMode = 'safe';
/** Where the choice is kept between visits. */
export const READING_MODE_KEY = 'localmail_reading_mode';

export interface ReadingModeChoice {
  mode: ReadingMode;
  label: string;
  /** What the mode does, in a few words, for the notice and the tooltip. */
  hint: string;
}

/** In order, from showing the most to showing the least. */
export const READING_MODES: readonly ReadingModeChoice[] = [
  { mode: 'full', label: 'Full', hint: 'Images shown. Senders can tell when you open a mail.' },
  { mode: 'safe', label: 'Safe', hint: 'Images held back until you ask.' },
  { mode: 'very-safe', label: 'Very safe', hint: 'Plain text only.' },
];

/** The mode a stored value names; anything else is the default. */
export function readingModeFrom(stored: string | null | undefined): ReadingMode {
  return READING_MODES.find((choice) => choice.mode === stored)?.mode ?? DEFAULT_READING_MODE;
}

export function readingModeChoice(mode: ReadingMode): ReadingModeChoice {
  return READING_MODES.find((choice) => choice.mode === mode) ?? READING_MODES[1];
}

/** Whether a mail opens as the sender laid it out, rather than as plain text. */
export function opensFormatted(mode: ReadingMode): boolean {
  return mode !== 'very-safe';
}

/** Whether a mail opens with its images loaded. */
export function opensWithImages(mode: ReadingMode): boolean {
  return mode === 'full';
}

// A style can fetch from the sender's server as an image does: a background, a
// list bullet, a cursor. A backslash can spell "url" in disguise, so a value
// with one goes too.
const FETCHES = /url\s*\(|image-set\s*\(|image\s*\(|@import|expression\s*\(|\\/i;

/** An inline style without the declarations that could load something. Empty when none is left. */
export function styleWithoutFetches(style: string): string {
  return style
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part && !FETCHES.test(part))
    .join('; ');
}
