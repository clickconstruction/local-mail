// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import React from 'react';
import { CodexSetup } from './ask/CodexSetup';
import { FolderInput } from 'lucide-react';
import { mailActions, openNativeTool, useSuggestedMoves } from './nativeToolActions';

export function NativeTools({ action }: { action: 'reviewMoves' | 'setupClaude' }) {
  const count = useSuggestedMoves();
  if (!mailActions()) return null;
  const open = () => void openNativeTool(action);
  if (action === 'setupClaude') {
    return <section className="rounded-lg border p-4 space-y-2">
      <h2 className="font-medium">Claude Code and Codex</h2>
      <p className="text-sm text-muted-foreground">
        Claude can search your mail and draft replies. What Claude reads goes to Anthropic.
        The Codex prompt sets up search and reading. Mail Codex reads may go to OpenAI.
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <button type="button" className="text-sm text-primary hover:underline" onClick={open}>Set up Claude Code…</button>
        <CodexSetup className="text-sm text-primary hover:underline" />
      </div>
    </section>;
  }
  const label = count ? `Review ${count} suggested ${count === 1 ? 'move' : 'moves'}` : 'Suggested moves…';
  return <button type="button" aria-label={label} className="process-moves flex w-full items-center gap-2 border-t px-4 py-3 text-left text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground"
    title={`${label} · Opening the report won’t move mail.`} onClick={open}>
    <FolderInput aria-hidden className="h-4 w-4 shrink-0" />
    <span className="truncate">{label}</span>
  </button>;
}
