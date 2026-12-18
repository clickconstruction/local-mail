// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The folder pane beside the mail list: how wide it is, whether it is open, and
// what a drag of the bar on its right edge does to both.

/** Where the pane's width and open state are kept between visits. */
export const FOLDER_PANE_KEY = 'localmail_folder_pane';
export const MIN_FOLDER_PANE_WIDTH = 120;
export const MAX_FOLDER_PANE_WIDTH = 440;
/** A drag that would leave the pane narrower than this closes it instead. */
export const CLOSE_BELOW_WIDTH = 72;
/** One press of an arrow key on the bar. */
export const KEY_STEP = 16;

export interface FolderPane {
  /** In pixels. Null until someone drags the bar: the pane then keeps its own width. */
  width: number | null;
  open: boolean;
}

export const DEFAULT_FOLDER_PANE: FolderPane = { width: null, open: true };

export function clampedWidth(width: number): number {
  return Math.round(Math.min(MAX_FOLDER_PANE_WIDTH, Math.max(MIN_FOLDER_PANE_WIDTH, width)));
}

/** The pane a stored value describes; anything unreadable is the default. */
export function folderPaneFrom(stored: string | null | undefined): FolderPane {
  if (!stored) return DEFAULT_FOLDER_PANE;
  try {
    const saved = JSON.parse(stored) as Partial<FolderPane> | null;
    if (!saved || typeof saved !== 'object') return DEFAULT_FOLDER_PANE;
    const width = typeof saved.width === 'number' && Number.isFinite(saved.width) ? clampedWidth(saved.width) : null;
    return { width, open: saved.open !== false };
  } catch {
    return DEFAULT_FOLDER_PANE;
  }
}

/**
 * The pane after its bar has been dragged `deltaX` pixels from where the drag
 * began. `startWidth` is the pane's width on screen then, 0 when it was closed.
 * Pulled far enough left the pane closes and keeps the width it had, so that
 * opening it again brings it back as it was.
 */
export function draggedFolderPane(pane: FolderPane, startWidth: number, deltaX: number): FolderPane {
  const wanted = startWidth + deltaX;
  if (wanted < CLOSE_BELOW_WIDTH) return { width: pane.width, open: false };
  return { width: clampedWidth(wanted), open: true };
}

export function toggledFolderPane(pane: FolderPane): FolderPane {
  return { width: pane.width, open: !pane.open };
}
