// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The reader with no mail open: an invitation to pick one, and a word about the list beside it.

import React from 'react';
import { Mail } from 'lucide-react';
import { Card, CardContent } from '../../components/ui/card';

interface ReaderEmptyProps {
  folder: string;
  /** What to say about the list beside the reader, in place of the folder's own hint. */
  hint?: React.ReactNode;
}

const INBOX_HINT = (
  <>
    Classic shows the newest mail first. Focus sorts mail by type.
    Use a row’s <strong>…</strong> to change how a sender’s mail is shown.
  </>
);

const ReaderEmpty: React.FC<ReaderEmptyProps> = ({ folder, hint }) => {
  const said = hint ?? (folder.toUpperCase() === 'INBOX' ? INBOX_HINT : null);
  return (
    <Card className="h-full flex flex-col min-h-0 rounded-none border-0 shadow-none">
      <CardContent className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <Mail aria-hidden className="h-9 w-9 text-muted-foreground" strokeWidth={1.4} />
        <p className="text-base font-medium">Select a message to read</p>
        {said && <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">{said}</p>}
      </CardContent>
    </Card>
  );
};

export default ReaderEmpty;
