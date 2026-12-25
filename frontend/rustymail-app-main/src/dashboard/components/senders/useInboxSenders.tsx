// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Everything the mail list takes from sender controls, in one call.

import React, { type RefObject } from 'react';
import { AdjustedSenders } from './AdjustedSenders';
import type { SenderRowsFeature } from './GroupRow';
import { useSenderMenuKey } from './senderMenuKey';
import { adjustedIn } from './senderPrefs';
import { senderRows } from './senderRows';
import { useSenderPrefs } from './useSenderPrefs';

interface InboxSenders {
  /** For the rows of the Inbox. */
  rows: SenderRowsFeature;
  /** The senders the owner adjusted, each with a way back. Nothing when there are none. */
  adjusted: React.ReactNode;
}

export function useInboxSenders(accountId: string | undefined, list: RefObject<HTMLElement | null>,
  compose: (address: string) => void): InboxSenders {
  const prefs = useSenderPrefs(accountId);
  useSenderMenuKey(list);
  const { addresses, loneDomains } = adjustedIn(prefs.store);
  return {
    rows: senderRows(prefs, compose),
    adjusted: addresses.length + loneDomains.length > 0 ? <AdjustedSenders store={prefs.store} change={prefs.change} /> : undefined,
  };
}
