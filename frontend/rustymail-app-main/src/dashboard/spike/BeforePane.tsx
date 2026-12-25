// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Today's inbox, over the made-up mail: the real switch and rows, with the row's
// "…" menu as the only way to change a sender, and only in Focus.

import React, { useState } from 'react';
import { EmailPagination } from '../components/emailList/EmailPagination';
import { EmailRows } from '../components/emailList/EmailRows';
import { InboxSwitch } from '../components/emailList/InboxViews';
import { updateRule, type Group, type Pages, type Rules } from '../components/emailList/inbox';
import { automaticFor, classicPage, CLASSIC_PAGE_ROWS, focusSections } from './fakeInbox';
import { PaneFrame } from './PaneFrame';
import { SpikeReader } from './SpikeReader';
import type { PaneProps } from './paneProps';

export function BeforePane({ inbox, view, chooseView, selectedUid, select, say, notInSpike }: PaneProps) {
  const [rules, setRules] = useState<Rules>({});
  const [pages, setPages] = useState<Pages>({});
  const [page, setPage] = useState(1);
  const sections = view === 'focus'
    ? focusSections(inbox, { pages, sectionOf: email => rules[email.sender_key ?? ''] ?? automaticFor(email) }) : undefined;
  const classic = classicPage(inbox, page);
  // The words EmailList.setRule says today.
  const setRule = (key: string, group?: Group) => {
    setRules(updateRule(rules, key, group));
    setPages({});
    say(group ? 'Sender grouped in ' + group[0].toUpperCase() + group.slice(1) : 'Automatic grouping restored',
      'Only the Focus view changed. Your messages stayed in the inbox.');
  };
  return (
    <PaneFrame label="Before" caption="Local Mail today"
      list={<>
        <InboxSwitch view={view} choose={next => { chooseView(next); setPages({}); setPage(1); }} />
        <EmailRows key={view + classic.page}
          focus={sections ? { sections, rules, filtering: false, setRule,
            go: (group, next) => setPages(previous => ({ ...previous, [group]: next })) } : undefined}
          filteredEmails={classic.emails} currentPage={classic.page} pageSize={CLASSIC_PAGE_ROWS} selectedUid={selectedUid}
          onEmailSelect={context => context && select(context.uid)} setSelectedEmail={() => {}} currentFolder="INBOX"
          handleMoveClick={(_, event) => { event.stopPropagation(); notInSpike('Move'); }}
          handleDeleteEmail={(_, event) => { event.stopPropagation(); notInSpike('Delete'); }} />
        {!sections && classic.pageCount > 1 && <EmailPagination currentPage={classic.page} setCurrentPage={setPage} totalPages={classic.pageCount} />}
      </>}
      reader={<SpikeReader email={inbox.find(email => email.uid === selectedUid)} />} />
  );
}
