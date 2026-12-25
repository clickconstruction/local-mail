// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for the reading pane (EmailBody.tsx), which reads its mail from the
// server. The header's markup is copied from it; `senderButton` is the one change.

import React, { useState } from 'react';
import { ChevronDown, Forward, Reply } from 'lucide-react';
import { formatDate } from '../components/emailList/format';
import type { Email } from '../components/emailList/types';

interface SpikeReaderProps {
  email?: Email;
  /** Sender controls: the sender's name as a button that opens the sender menu. */
  senderButton?: React.ReactNode;
}

const TOOL = 'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground';

export function SpikeReader({ email, senderButton }: SpikeReaderProps) {
  const [details, setDetails] = useState(false);
  if (!email) {
    return <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">Choose a mail in the list to read it here.</div>;
  }
  const name = email.from_name || email.from_address || 'Unknown sender';
  const from = email.from_name && email.from_address ? email.from_name + ' <' + email.from_address + '>' : name;
  const date = formatDate(email.date, email.internal_date);
  const who = <div className="mt-1 text-muted-foreground [overflow-wrap:anywhere]"><p>From: {from}</p><p>To: {email.to_addresses.join(', ')}</p></div>;
  return (
    <article className="message-reader flex h-full min-h-0 flex-col bg-background">
      <div className="flex shrink-0 items-center gap-0.5 border-b px-2 py-1.5" aria-hidden>
        <span className={TOOL}><Reply className="h-4 w-4" />Reply</span>
        <span className={TOOL}><Forward className="h-4 w-4" />Forward</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <header className="px-4 py-3">
          <h2 className="text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{email.subject || '(No subject)'}</h2>
          {senderButton ? (
            <div className="mt-1 text-sm">
              <div className="flex items-center gap-1 text-muted-foreground">
                {senderButton}
                <button type="button" title="Message details" aria-expanded={details} onClick={() => setDetails(!details)}
                  className="rounded p-0.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <ChevronDown className={'h-3.5 w-3.5 ' + (details ? 'rotate-180' : '')} aria-hidden />
                </button>
                <span className="ml-auto shrink-0 text-xs">{date}</span>
              </div>
              {details && who}
            </div>
          ) : (
            <details className="group mt-1 text-sm">
              <summary className="flex cursor-pointer items-center gap-1 text-muted-foreground" title="Message details">
                <span className="min-w-0 truncate">{name}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 group-open:rotate-180" aria-hidden />
                <span className="ml-auto shrink-0 text-xs">{date}</span>
              </summary>
              {who}
            </details>
          )}
        </header>
        <div className="reader-plain whitespace-pre-wrap border-t px-4 py-3 leading-relaxed [overflow-wrap:anywhere]">{email.body_text}</div>
      </div>
    </article>
  );
}
