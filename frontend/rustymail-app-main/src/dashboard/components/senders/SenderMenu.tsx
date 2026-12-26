// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The sender menu as the dashboard uses it: the popover, wired to the account's
// preferences, to Search and to the mail exchanged with the sender. A row's button
// and the reading pane's sender button both open this.

import React, { useState } from 'react';
import { useToast } from '../../../hooks/use-toast';
import type { Group } from '../emailList/inbox';
import { askForPersonSearch, PERSON_SEARCH_OFFERED } from '../search/personSearch';
import { usePersonSummary } from '../search/useMailSearch';
import { SenderPopover } from './SenderPopover';
import type { SenderPrefsAccess } from './useSenderPrefs';

// Read only while the menu is open: the popover draws its content only then.
function MailWithThem({ address }: { address: string }) {
  const { data: person } = usePersonSummary(address);
  return person ? <>{person.mails_from.toLocaleString()} from them, {person.mails_to.toLocaleString()} to them</> : null;
}

interface SenderMenuProps {
  /** Lower-case address. */
  address: string;
  name: string | null;
  /** The category chosen for the mail the menu opens from. Absent while it is being read. */
  automatic?: Group;
  prefs: SenderPrefsAccess;
  compose: (address: string) => void;
  /** Given when something besides the button opens the menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Which end of what opens it the menu lines up with. */
  align?: 'start' | 'end';
  /** The button that opens the menu, or the place it hangs from when something else opens it. */
  children: React.ReactNode;
}

export function SenderMenu({ address, name, automatic, prefs, compose, open, onOpenChange, align, children }: SenderMenuProps) {
  const { toast } = useToast();
  const [ownOpen, setOwnOpen] = useState(false);
  const setOpen = onOpenChange ?? setOwnOpen;
  // The menu makes way for what it opened; it would otherwise lie over it.
  const leaveFor = (action: () => void) => () => { setOpen(false); action(); };
  return (
    <SenderPopover open={open ?? ownOpen} onOpenChange={setOpen} align={align} address={address} name={name} automatic={automatic}
      store={prefs.store} change={prefs.change} summary={<MailWithThem address={address} />}
      copied={() => toast({ title: 'Address copied' })}
      compose={leaveFor(() => compose(address))}
      search={PERSON_SEARCH_OFFERED ? leaveFor(() => askForPersonSearch(address)) : undefined}>
      {children}
    </SenderPopover>
  );
}
