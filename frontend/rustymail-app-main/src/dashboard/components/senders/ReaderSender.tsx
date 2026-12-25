// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The sender's name in the reading pane, as the button that opens the sender menu.
// It also says, at a glance, that this sender is a priority one or has been adjusted.

import React, { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { SendMailDialog } from '../SendMailDialog';
import { PriorityMark } from './GroupRow';
import { SENDER_MENU_KEY } from './senderConfig';
import { SenderMenu } from './SenderMenu';
import { onSenderMenuAsked } from './senderMenuKey';
import { isAdjusted, prefsFor } from './senderPrefs';
import { useAutomaticCategory } from './useAutomaticCategory';
import { useSenderPrefs } from './useSenderPrefs';

interface ReaderSenderProps {
  accountId: string;
  /** The address new mail is written from. */
  accountEmail: string;
  /** Lower-case address of the mail's sender. */
  address: string;
  name: string | null;
  subject: string;
  isReply: boolean;
}

export function ReaderSender({ accountId, accountEmail, address, name, subject, isReply }: ReaderSenderProps) {
  const prefs = useSenderPrefs(accountId);
  const automatic = useAutomaticCategory(address, subject, isReply);
  const [open, setOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Readers stay mounted behind other screens; only the one on screen answers the key.
  useEffect(() => onSenderMenuAsked(() => { if (button.current?.offsetParent) setOpen(true); }), []);
  return (
    <>
      <SenderMenu address={address} name={name} automatic={automatic} prefs={prefs} compose={() => setComposing(true)}
        open={open} onOpenChange={setOpen}>
        <button ref={button} type="button" title={`Sender settings (${SENDER_MENU_KEY.toUpperCase()})`}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 font-medium text-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="truncate">{name?.trim() || address}</span>
          {prefsFor(prefs.store, address).priority && <PriorityMark />}
          {isAdjusted(prefs.store, address) && (
            <SlidersHorizontal className="h-3 w-3 shrink-0 text-accent-foreground" role="img" aria-label="You have adjusted this sender" />
          )}
        </button>
      </SenderMenu>
      {composing && (
        <SendMailDialog open onOpenChange={setComposing} accountEmail={accountEmail} mode="compose" composeTo={address} />
      )}
    </>
  );
}
