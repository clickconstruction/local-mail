// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// S opens the sender menu for the mail being read. The mail list owns the key,
// because only the Mail screen has it (S skips a mail on the Process screen); the
// reading pane beside the list answers, because the menu hangs from its sender button.

import { useEffect, type RefObject } from 'react';
import { isTyping } from '../../utils/isTyping';
import { SENDER_MENU_KEY } from './senderConfig';

const SENDER_MENU_EVENT = 'localmail:open-sender-menu';
// A dialog, a confirmation or an open menu owns its keys.
const KEY_OWNERS = '[role="dialog"], [role="alertdialog"], [role="menu"][data-state="open"]';

/** Asks for the sender menu when S is pressed while the list is on screen and nothing else has the keyboard. */
export function useSenderMenuKey(list: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.key.toLowerCase() !== SENDER_MENU_KEY) return;
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      // The list stays mounted behind the other screens, where the key is not its own.
      if (!list.current?.offsetParent || document.querySelector(KEY_OWNERS)) return;
      event.preventDefault();
      window.dispatchEvent(new CustomEvent(SENDER_MENU_EVENT));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [list]);
}

/** Calls `open` each time the sender menu is asked for. Returns how to stop listening. */
export function onSenderMenuAsked(open: () => void): () => void {
  window.addEventListener(SENDER_MENU_EVENT, open);
  return () => window.removeEventListener(SENDER_MENU_EVENT, open);
}
