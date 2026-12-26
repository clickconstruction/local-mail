// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Under a mail's subject in the reading pane: who sent it and when, with the full
// From and To lines one press away.

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface MessageWhoProps {
  /** The sender's name as a button of its own (sender controls). Absent: the plain name. */
  sender?: React.ReactNode;
  name: string;
  /** The whole From line: name and address. */
  from: string;
  to: string;
  date: string;
}

export function MessageWho({ sender, name, from, to, date }: MessageWhoProps) {
  const [details, setDetails] = useState(false);
  return (
    <div className="mt-1 text-sm">
      <div className="flex items-center gap-1 text-muted-foreground">
        {sender ?? <span className="min-w-0 truncate">{name}</span>}
        <button type="button" title="Message details" aria-label="Message details" aria-expanded={details} onClick={() => setDetails(!details)}
          className="shrink-0 rounded p-0.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronDown className={'h-3.5 w-3.5 ' + (details ? 'rotate-180' : '')} aria-hidden />
        </button>
        <span className="ml-auto shrink-0 text-xs">{date}</span>
      </div>
      {details && (
        <div className="mt-1 text-muted-foreground [overflow-wrap:anywhere]">
          <p>From: {from}</p>
          {to && <p>To: {to}</p>}
        </div>
      )}
    </div>
  );
}
