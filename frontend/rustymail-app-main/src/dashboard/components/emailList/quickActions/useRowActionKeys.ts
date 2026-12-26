// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Listens for the quick actions' keys and hands each to the mail it acts on.

import { useEffect, useRef } from 'react';
import { keyIsTaken, keyTargetUid, rowActionForKey, type RowAction } from './rowActions';

const DIALOGS = '[role="dialog"], [role="alertdialog"]';
const MENUS = '[role="menu"]';

interface UseRowActionKeysArgs {
  /** False while the list is not the screen the keys belong to; asked at each key press. */
  isActive: () => boolean;
  /** UID of the open mail: the one in the list's preview, or else in the reading pane. */
  openUid?: number;
  /** UID of the row whose strip is pointed at, if any. */
  pointedUid: number | null;
  /** UIDs of the rows on screen. */
  visibleUids: readonly number[];
  /** How many of the open dialogs are the list's own (its preview of a mail). */
  ownDialogs: number;
  onKeyAction: (action: RowAction, uid: number) => void;
}

export function useRowActionKeys(args: UseRowActionKeysArgs): void {
  // Kept in a ref so the one listener always acts on what is on screen now.
  const latest = useRef(args);
  useEffect(() => {
    latest.current = args;
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const { isActive, openUid, pointedUid, visibleUids, ownDialogs, onKeyAction } = latest.current;
      if (event.defaultPrevented) return;
      const action = rowActionForKey(event, event.target as HTMLElement | null);
      if (!action || !isActive()) return;
      const owners = { dialogs: document.querySelectorAll(DIALOGS).length, ownDialogs, menus: document.querySelectorAll(MENUS).length };
      if (keyIsTaken(action, owners)) return;
      const uid = keyTargetUid(pointedUid, openUid, visibleUids);
      if (uid === undefined) return;
      event.preventDefault();
      onKeyAction(action, uid);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
