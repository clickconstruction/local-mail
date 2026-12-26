// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// How the quick-action strip sits on a mail row. It lies over the end of the subject
// and preview lines, so showing it never re-cuts the row's text and never touches the
// sender or the date above.

// The subject and preview lines, which the strip lies over. It is a container so the
// strip can drop to Delete and More when the list is dragged narrow.
export const STRIP_HOST_CLASS_NAME = 'relative [container-type:inline-size]';

// Strip actions other than Delete and More need this much room (20rem is 320px).
export const STRIP_ROOMY_ONLY_CLASS_NAME = 'hidden [@container(min-width:20rem)]:inline-flex';

// A row that is not the open mail is filled while the keyboard is on its strip or its
// More menu is open, as it is under the pointer: the strip always has its row's colour.
const ROW_HOLDS_STRIP = 'has-[:focus-visible]:bg-muted has-[[data-state=open]]:bg-muted';

/** Added to a row's own class names (rowSelection.ts) when it carries a strip. */
export function rowWithStripClassName(isSelected: boolean): string {
  return isSelected ? '' : ROW_HOLDS_STRIP;
}

// -right-1 lets the last button's edge line up with the date above it.
export const STRIP_ANCHOR_CLASS_NAME = 'absolute inset-y-0 -right-1 flex';

// Clipped, never display:none, so Tab still reaches the buttons (as the row's old
// buttons were). Shown under the pointer, with the keyboard on it, or while its menu is open.
export const STRIP_REVEAL_CLASS_NAME =
  'flex sr-only group-hover:not-sr-only group-has-[:focus-visible]:not-sr-only group-has-[[data-state=open]]:not-sr-only';

export interface StripSurface {
  // The strip's own fill, which hides the text beneath it.
  fill: string;
  // The stretch to its left where the text fades out.
  fade: string;
}

/** The strip takes the colour of the row it lies on: the open mail's, or a pointed-at row's. */
export function stripSurface(isSelected: boolean): StripSurface {
  return isSelected
    ? { fill: 'bg-accent', fade: 'bg-gradient-to-r from-accent/0 to-accent' }
    : { fill: 'bg-muted', fade: 'bg-gradient-to-r from-muted/0 to-muted' };
}

const STRIP_BUTTON = 'h-6 w-6 items-center justify-center rounded-md text-muted-foreground '
  + 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// One muted colour for every action. Only Delete turns red, and only when pointed at.
export const STRIP_BUTTON_CLASS_NAME = `${STRIP_BUTTON} hover:bg-foreground/10 hover:text-foreground`;
export const STRIP_DELETE_BUTTON_CLASS_NAME =
  `${STRIP_BUTTON} hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400`;
