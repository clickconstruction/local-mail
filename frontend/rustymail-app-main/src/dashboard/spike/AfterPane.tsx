// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The same inbox with sender controls: the sender menu from the reader, from any
// row and from the keyboard; grouped senders as one row; priority senders on top.

import React, { useEffect, useState } from 'react';
import { Ellipsis, SlidersHorizontal } from 'lucide-react';
import { EmailPagination } from '../components/emailList/EmailPagination';
import { EmailRows } from '../components/emailList/EmailRows';
import { InboxSwitch } from '../components/emailList/InboxViews';
import type { Pages } from '../components/emailList/inbox';
import { ROW_BUTTON_FOCUS_CLASS_NAME } from '../components/emailList/rowSelection';
import type { Email } from '../components/emailList/types';
import { AdjustedSenders } from '../components/senders/AdjustedSenders';
import { collapseGrouped, isUnread, type SenderGroup } from '../components/senders/groupRows';
import { PriorityMark, type SenderRowsFeature } from '../components/senders/GroupRow';
import { SENDER_MENU_KEY, SHARED_MAIL_PROVIDERS } from '../components/senders/senderConfig';
import { addressKey, domainCovers, isAdjusted, prefsFor, sectionFor, type SenderPrefStore } from '../components/senders/senderPrefs';
import { SenderPopover } from '../components/senders/SenderPopover';
import { automaticFor, classicPage, CLASSIC_PAGE_ROWS, focusSections } from './fakeInbox';
import { SPIKE_SHARED_PROVIDER } from './fixtureMail';
import { PaneFrame } from './PaneFrame';
import { SpikeReader } from './SpikeReader';
import { SpikeSearch, type SpikeSearchState } from './SpikeSearch';
import type { PaneProps } from './paneProps';

interface AfterPaneProps extends PaneProps {
  store: SenderPrefStore;
  setStore: (store: SenderPrefStore) => void;
  compose: (address: string) => void;
}

const SHARED = [...SHARED_MAIL_PROVIDERS, SPIKE_SHARED_PROVIDER];
const stop = (event: React.SyntheticEvent) => event.stopPropagation();
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export function AfterPane({ inbox, view, chooseView, selectedUid, select, say, notInSpike, store, setStore, compose }: AfterPaneProps) {
  const [pages, setPages] = useState<Pages>({});
  const [page, setPage] = useState(1);
  const [readerMenu, setReaderMenu] = useState(false);
  const [search, setSearch] = useState<SpikeSearchState | null>(null);
  const selected = inbox.find(email => email.uid === selectedUid);

  const rowsOf = (emails: Email[]) => collapseGrouped(emails, store);
  const isPriority = (email: Email) => !!prefsFor(store, email.from_address).priority;
  const sections = view === 'focus' ? focusSections(inbox, { pages, rowsOf,
    sectionOf: email => sectionFor(prefsFor(store, email.from_address), automaticFor(email)),
    pinned: email => isPriority(email) && isUnread(email) }) : undefined;
  const classic = classicPage(inbox, page, rowsOf);

  const change = (next: SenderPrefStore, said: string) => {
    setStore(next);
    setPages({});
    say(said, 'Only how the Inbox is shown changed. No mail moved.');
  };
  const searchFrom = (title: string, from: string, matches: (email: Email) => boolean) => {
    setReaderMenu(false);
    setSearch({ title, from, results: inbox.filter(matches) });
  };
  const searchSender = (email: Email) => searchFrom(email.from_name || email.from_address || '', email.from_address ?? '',
    other => addressKey(other.from_address) === addressKey(email.from_address));
  const searchGroup = (group: SenderGroup) => {
    const domain = group.key.slice('domain:'.length);
    if (group.by === 'sender') searchSender(group.emails[0]);
    else searchFrom(group.label, domain, email => domainCovers(domain, addressKey(email.from_address).split('@')[1] ?? ''));
  };
  // The one menu, wherever it opens from: only its button and its place differ.
  const menuFor = (email: Email, button: React.ReactNode, place: { open?: boolean; onOpenChange?: (open: boolean) => void; align?: 'start' | 'end' }) => {
    const address = addressKey(email.from_address);
    const from = inbox.filter(other => addressKey(other.from_address) === address).length;
    return (
      <SenderPopover {...place} address={address} name={email.from_name} automatic={automaticFor(email)} store={store} sharedProviders={SHARED}
        summary={from + ' from them in this inbox'} change={change} copied={() => say('Address copied')}
        compose={() => { setReaderMenu(false); compose(address); }} search={() => searchSender(email)}>
        {button}
      </SenderPopover>
    );
  };
  const senders: SenderRowsFeature = {
    collapse: rowsOf, isPriority, openInSearch: searchGroup,
    menu: email => email.from_address ? (
      <span onClick={stop} onDoubleClick={stop} onKeyDown={stop}>
        {menuFor(email, (
          <button type="button" className={'flex rounded p-0.5 hover:bg-primary/10 ' + ROW_BUTTON_FOCUS_CLASS_NAME} title="Sender settings" aria-label="Sender settings">
            <Ellipsis className="h-4 w-4" />
          </button>
        ), {})}
      </span>
    ) : null,
  };

  // S opens the menu for the open mail, unless something else has the keyboard.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== SENDER_MENU_KEY || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target) || !selected?.from_address || search || document.querySelector('[role="dialog"], [role="menu"]')) return;
      event.preventDefault();
      setReaderMenu(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, search]);

  const senderButton = selected?.from_address ? menuFor(selected, (
    <button type="button" title="Sender settings (S)" data-testid="reader-sender"
      className="inline-flex min-w-0 items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 font-medium text-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="truncate">{selected.from_name || selected.from_address}</span>
      {isPriority(selected) && <PriorityMark />}
      {isAdjusted(store, selected.from_address) && <SlidersHorizontal className="h-3 w-3 shrink-0 text-accent-foreground" role="img" aria-label="You have adjusted this sender" />}
    </button>
  ), { open: readerMenu, onOpenChange: setReaderMenu }) : undefined;

  return (
    <PaneFrame accent label="After" caption="With sender controls" extra={<AdjustedSenders store={store} change={change} />}
      list={<>
        <InboxSwitch view={view} choose={next => { chooseView(next); setPages({}); setPage(1); }} />
        <EmailRows key={view + classic.page} senders={senders}
          focus={sections ? { sections, rules: {}, filtering: false, setRule: () => {},
            go: (group, next) => setPages(previous => ({ ...previous, [group]: next })) } : undefined}
          filteredEmails={classic.emails} currentPage={classic.page} pageSize={CLASSIC_PAGE_ROWS} selectedUid={selectedUid}
          onEmailSelect={context => { if (context) { setSearch(null); select(context.uid); } }} setSelectedEmail={() => {}} currentFolder="INBOX"
          handleMoveClick={(_, event) => { event.stopPropagation(); notInSpike('Move'); }}
          handleDeleteEmail={(_, event) => { event.stopPropagation(); notInSpike('Delete'); }} />
        {!sections && classic.pageCount > 1 && <EmailPagination currentPage={classic.page} setCurrentPage={setPage} totalPages={classic.pageCount} />}
      </>}
      reader={search
        ? <SpikeSearch search={search} close={() => setSearch(null)} open={uid => { setSearch(null); select(uid); }} />
        : <SpikeReader email={selected} senderButton={senderButton} />} />
  );
}
