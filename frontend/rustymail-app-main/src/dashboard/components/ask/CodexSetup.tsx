// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// https://mozilla.org/MPL/2.0/

import { useRef, useState } from 'react';
import { Check, Copy, SquareTerminal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { codexPrompt } from './codexPrompt';

export function CodexSetupContent() {
  const field = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<'ready' | 'copied' | 'manual'>('ready');
  const prompt = codexPrompt(window.location.origin);

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus('copied');
    } catch {
      field.current?.focus();
      field.current?.select();
      setStatus('manual');
    }
  }

  return (
    <DialogContent className="max-h-[85vh] gap-3 overflow-y-auto p-5 sm:max-w-lg">
      <DialogTitle className="flex items-center gap-2 text-base">
        <SquareTerminal size={18} className="text-primary" aria-hidden /> Set up Codex
      </DialogTitle>
      <DialogDescription>
        Keep Local Mail open. Copy this prompt into a new Codex chat on this Mac to set up mail search and reading.
      </DialogDescription>
      <textarea ref={field} readOnly aria-label="Codex setup prompt" value={prompt}
        className="block h-[min(46vh,23rem)] w-full resize-y rounded-md border bg-muted/50 p-3 text-sm leading-5 focus-visible:outline-primary" />
      <p className="text-xs leading-5 text-muted-foreground">
        The prompt contains no mail or access key. After setup, mail Codex reads may go to OpenAI.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span role="status" className="text-xs text-muted-foreground">
          {status === 'manual' ? 'Press ⌘C to copy the selected prompt.' : status === 'copied' ? 'Paste in Codex with ⌘V.' : 'Copying does not connect Codex.'}
        </span>
        <Button type="button" size="sm" onClick={() => void copy()}>
          {status === 'copied' ? <><Check aria-hidden /> Copied</> : <><Copy aria-hidden /> Copy prompt</>}
        </Button>
      </div>
    </DialogContent>
  );
}

export function CodexSetup({ className }: { className: string }) {
  return (
    <Dialog>
      <DialogTrigger className={className}>Codex setup</DialogTrigger>
      <CodexSetupContent />
    </Dialog>
  );
}
