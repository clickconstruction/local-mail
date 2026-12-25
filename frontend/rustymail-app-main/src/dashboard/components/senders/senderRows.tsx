// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the Inbox list needs from sender controls: the button on every row that
// opens the sender menu, the priority mark, and where a group's other mail is.

import React from 'react';
import { Ellipsis } from 'lucide-react';
import { ROW_BUTTON_FOCUS_CLASS_NAME } from '../emailList/rowSelection';
import type { SenderRowsFeature } from './GroupRow';
import { searchPersonFor } from './groupRows';
import { askForPersonSearch, PERSON_SEARCH_OFFERED } from '../search/personSearch';
import { SenderMenu } from './SenderMenu';
import { addressKey, prefsFor } from './senderPrefs';
import type { SenderPrefsAccess } from './useSenderPrefs';

// A press on the button or in its menu is not a press on the row, which would open the mail.
const stop = (event: React.SyntheticEvent) => event.stopPropagation();

export function senderRows(prefs: SenderPrefsAccess, compose: (address: string) => void): SenderRowsFeature {
  return {
    isPriority: email => !!prefsFor(prefs.store, email.from_address).priority,
    openInSearch: PERSON_SEARCH_OFFERED ? group => askForPersonSearch(searchPersonFor(group)) : undefined,
    menu: email => email.from_address ? (
      <span onClick={stop} onDoubleClick={stop} onKeyDown={stop}>
        <SenderMenu address={addressKey(email.from_address)} name={email.from_name} automatic={email.automatic} prefs={prefs} compose={compose}>
          <button type="button" title="Sender settings" aria-label="Sender settings"
            className={'flex rounded p-0.5 hover:bg-primary/10 ' + ROW_BUTTON_FOCUS_CLASS_NAME}>
            <Ellipsis className="h-4 w-4" />
          </button>
        </SenderMenu>
      </span>
    ) : null,
  };
}
