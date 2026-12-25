// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The sender controls spike: today's inbox and the proposed one, side by side,
// over the same made-up mail. Development builds only; see main.tsx.

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { SendMailDialog } from '../components/SendMailDialog';
import type { InboxView } from '../components/emailList/inbox';
import { EMPTY_STORE, notifies, prefsFor, readStore, type SenderPrefStore } from '../components/senders/senderPrefs';
import { AfterPane } from './AfterPane';
import { BeforePane } from './BeforePane';
import { automaticFor } from './fakeInbox';
import { arrivingMail, EXAMPLE_SETTINGS, fixtureInbox, SENDERS, SPIKE_ACCOUNT } from './fixtureMail';

// The spike keeps its own preferences, apart from the dashboard's.
const STORE_KEY = 'localmail.spike.senderPrefs';
type Layout = 'both' | 'before' | 'after';
const LAYOUTS: { value: Layout; label: string }[] = [
  { value: 'both', label: 'Side by side' }, { value: 'before', label: 'Before' }, { value: 'after', label: 'After' }];
type Who = keyof typeof SENDERS;

export default function SenderControlsSpike() {
  const { toast } = useToast();
  const [inbox, setInbox] = useState(() => fixtureInbox());
  const [view, setView] = useState<InboxView>('focus');
  const [selectedUid, setSelectedUid] = useState<number>();
  const [store, setStoreState] = useState(() => readStore(localStorage.getItem(STORE_KEY)));
  const [layout, setLayout] = useState<Layout>('both');
  const [arriving, setArriving] = useState<Who>('tracking');
  const [composeTo, setComposeTo] = useState<string | null>(null);
  // Starting over gives both sides a fresh copy of themselves.
  const [generation, setGeneration] = useState(0);

  const say = (title: string, description?: string) => toast({ title, description });
  const setStore = (next: SenderPrefStore) => {
    setStoreState(next);
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  };
  // Opening a mail marks it read, on both sides at once.
  const select = (uid: number) => {
    setSelectedUid(uid);
    setInbox(previous => previous.map(email => email.uid === uid && !email.flags.includes('Seen')
      ? { ...email, flags: [...email.flags, 'Seen'] } : email));
  };
  const deliver = () => {
    const mail = arrivingMail(arriving, Math.max(...inbox.map(email => email.uid)) + 1);
    setInbox(previous => [mail, ...previous]);
    const notify = notifies(prefsFor(store, mail.from_address), automaticFor(mail));
    say(notify ? 'After: a notification for ' + mail.from_name : 'After: ' + mail.from_name + ' arrives quietly',
      'Before: Local Mail posts no notifications today. The spike only reports the decision; nothing is posted to macOS.');
  };
  const startOver = () => {
    setStore(EMPTY_STORE);
    setInbox(fixtureInbox());
    setSelectedUid(undefined);
    setGeneration(generation + 1);
  };
  const shared = { inbox, view, chooseView: setView, selectedUid, select, say,
    notInSpike: (what: string) => say(what + ' is not part of this spike') };

  return (
    <div className="flex h-screen flex-col gap-3 bg-muted/40 p-3 text-foreground">
      <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-base font-semibold">Sender controls: before and after</h1>
          <p className="text-xs text-muted-foreground">Made-up mail. The list rows, the view switch, the sender menu and compose are the real components; the server, the reader and Search are stand-ins.</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex gap-0.5 rounded-lg bg-muted p-1" role="group" aria-label="Layout">
            {LAYOUTS.map(choice => (
              <button type="button" key={choice.value} aria-pressed={layout === choice.value} onClick={() => setLayout(choice.value)}
                className={'rounded-md px-2.5 py-0.5 text-xs font-medium ' + (layout === choice.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                {choice.label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">New mail from
            <select value={arriving} onChange={event => setArriving(event.target.value as Who)} aria-label="Sender of the test mail"
              className="h-7 rounded-md border bg-background px-1.5 text-xs text-foreground">
              {(Object.keys(SENDERS) as Who[]).map(who => <option key={who} value={who}>{SENDERS[who].address}</option>)}
            </select>
          </label>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={deliver}>Deliver</Button>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" title="Adjust three senders in the After pane, to see the difference at once"
            onClick={() => setStore(readStore(JSON.stringify(EXAMPLE_SETTINGS)))}>Apply example</Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={startOver}>Start over</Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 gap-3">
        {layout !== 'after' && <BeforePane key={'before' + generation} {...shared} />}
        {layout !== 'before' && <AfterPane key={'after' + generation} {...shared} store={store} setStore={setStore} compose={setComposeTo} />}
      </div>
      {composeTo !== null && (
        <SendMailDialog open onOpenChange={open => { if (!open) setComposeTo(null); }} accountEmail={SPIKE_ACCOUNT} composeTo={composeTo} />
      )}
    </div>
  );
}
