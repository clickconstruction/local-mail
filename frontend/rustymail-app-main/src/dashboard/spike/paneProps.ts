// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import type { InboxView } from '../components/emailList/inbox';
import type { Email } from '../components/emailList/types';

/** What both sides of the comparison share: the same mail, view and open mail. */
export interface PaneProps {
  inbox: Email[];
  view: InboxView;
  chooseView: (view: InboxView) => void;
  selectedUid?: number;
  select: (uid: number) => void;
  /** Show a short message, as the dashboard's toasts do. */
  say: (title: string, description?: string) => void;
  /** A row button that belongs to another feature was pressed. */
  notInSpike: (what: string) => void;
}
