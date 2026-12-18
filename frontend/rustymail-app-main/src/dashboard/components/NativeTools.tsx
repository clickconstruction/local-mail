// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import React from 'react';
import { mailActions, openNativeTool, useSuggestedMoves } from './nativeToolActions';

export function NativeTools({ action }: { action: 'reviewMoves' | 'setupClaude' }) {
  const count = useSuggestedMoves();
  if (!mailActions()) return null;
  const open = () => void openNativeTool(action);
  if (action === 'setupClaude') {
    return <section className="rounded-lg border p-4 space-y-2">
      <h2 className="font-medium">Claude Code</h2>
      <p className="text-sm text-muted-foreground">
        Claude can search your mail and draft replies. What Claude reads goes to Anthropic.
        Opening settings won’t connect it.
      </p>
      <button type="button" className="text-sm text-primary hover:underline" onClick={open}>Set up Claude Code…</button>
    </section>;
  }
  return <button type="button" className="self-start text-sm py-1 text-primary hover:underline"
    title="Review suggestions across accounts. Opening the report won’t move mail." onClick={open}>
    {count ? `Review ${count} suggested ${count === 1 ? 'move' : 'moves'}` : 'Suggested moves…'}
  </button>;
}
