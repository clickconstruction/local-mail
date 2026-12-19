// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// What happens around a mail leaving the list: which key press asks for it, and
// which mail opens in its place.

// The server's words when a mail asked into Trash is there already
// (src/dashboard/services/process/processor.rs). They arrive behind the kind of
// error, as in "Bad request: The mail is already in Trash."
const ALREADY_IN_TRASH = 'The mail is already in Trash.';

/** Whether a refused move to Trash was refused because the mail is in Trash already. */
export function isAlreadyInTrash(error: unknown): boolean {
  return error instanceof Error && error.message.endsWith(ALREADY_IN_TRASH);
}

export interface KeyPress {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
}

/** What the key press landed on, as far as it matters here. */
export interface KeyTarget {
  tagName?: string;
  isContentEditable?: boolean;
}

const TYPING_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];

/**
 * Whether a key press asks to delete the open mail. The Mac's delete key reports
 * Backspace and fn+delete reports Delete. A press with a modifier belongs to another
 * shortcut, a held key must not run down the list, and a press inside a field is typing.
 */
export function isDeleteKey(press: KeyPress, target?: KeyTarget | null): boolean {
  if (press.key !== 'Backspace' && press.key !== 'Delete') return false;
  if (press.metaKey || press.ctrlKey || press.altKey || press.shiftKey || press.repeat) return false;
  if (!target) return true;
  return !target.isContentEditable && !TYPING_TAGS.includes((target.tagName ?? '').toUpperCase());
}

/**
 * The mail that takes a removed mail's place, with its position in the list once the
 * removed one is gone: the mail below it, or the one above when it was last. Nothing
 * when it was the only mail or is not in the list.
 */
export function nextAfterRemoval<T extends { uid: number }>(
  visible: readonly T[],
  removedUid: number,
): { mail: T; position: number } | undefined {
  const at = visible.findIndex((mail) => mail.uid === removedUid);
  if (at === -1) return undefined;
  if (at + 1 < visible.length) return { mail: visible[at + 1], position: at };
  if (at > 0) return { mail: visible[at - 1], position: at - 1 };
  return undefined;
}

// Asks the mail list to move the mail in the reading pane to the trash folder, the
// way the delete key does. The detail carries the mail's uid.
export const DELETE_OPEN_MAIL_EVENT = 'localmail:delete-open-mail';
