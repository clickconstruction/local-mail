// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Laptop, MailPlus, MessageCircle, Sparkles, Terminal, type LucideIcon } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAccount } from '@/contexts/AccountContext';
import { Dialog } from '@/components/ui/dialog';
import { CodexSetupContent } from './ask/CodexSetup';
import { openNativeTool } from './nativeToolActions';

export interface InlineAsk {
  open: boolean;
  toggle: () => void;
}

interface AskMenuProps {
  inline?: InlineAsk;
  onOpenAssistant: () => void;
  onAddAccount: () => void;
}

function Choice({ icon: Icon, title, hint, onSelect, disabled }: {
  icon: LucideIcon; title: string; hint: string; onSelect: () => void; disabled?: boolean;
}) {
  return (
    <DropdownMenuItem onSelect={onSelect} disabled={disabled} className="cursor-pointer gap-3 rounded-lg px-3 py-2.5">
      <Icon className="h-4 w-4 shrink-0 text-violet-700 dark:text-violet-400" aria-hidden="true" />
      <span className="flex-1">
        <span className="block text-[13px] font-medium">{title}</span>
        <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{hint}</span>
      </span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </DropdownMenuItem>
  );
}

export default function AskMenu({ inline, onOpenAssistant, onAddAccount }: AskMenuProps) {
  const { currentAccount, loading } = useAccount();
  const [open, setOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const navigate = useRef<(() => void) | null>(null);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && inline?.open && !event.defaultPrevented &&
          !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"][data-state="open"]')) {
        event.preventDefault();
        inline.toggle();
        return;
      }
      if (event.defaultPrevented || event.isComposing || event.repeat || !event.metaKey ||
          !event.shiftKey || event.altKey || event.ctrlKey || event.key.toLowerCase() !== 'k') return;
      if (!open && document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"][data-state="open"]')) return;
      event.preventDefault();
      if (inline) inline.toggle();
      else setOpen(!open);
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [open, inline]);

  if (inline) {
    return <button type="button" className="mac-ask inline-flex items-center justify-center rounded-full"
      title="Ask about mail (⇧⌘K)" aria-keyshortcuts="Meta+Shift+K"
      aria-expanded={inline.open} aria-controls={inline.open ? 'mail-ask' : undefined} onClick={inline.toggle}>
      <Sparkles aria-hidden="true" size={14} fill="currentColor" strokeWidth={1.5} />
      Ask
    </button>;
  }

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button type="button" className="mac-ask inline-flex items-center justify-center rounded-full"
            title="Ask about mail or set up an agent (⇧⌘K)" aria-keyshortcuts="Meta+Shift+K">
            <Sparkles aria-hidden="true" size={15} fill="currentColor" strokeWidth={1.5} />
            Ask
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end" sideOffset={7} collisionPadding={10}
          className="w-[332px] max-w-[calc(100vw-20px)] rounded-xl p-1.5 shadow-xl"
          aria-label="Ask Local Mail"
          onCloseAutoFocus={event => {
            // Let the destination take focus instead of returning it to the Ask button.
            const go = navigate.current;
            navigate.current = null;
            if (go) {
              event.preventDefault();
              go();
            }
          }}
        >
          <DropdownMenuLabel className="flex items-center justify-between px-3 text-[13px]">
            Ask Local Mail
            <kbd className="font-sans text-xs font-normal text-muted-foreground">⇧⌘K</kbd>
          </DropdownMenuLabel>
          {currentAccount ? (
            <Choice icon={MessageCircle} title="Open Assistant" hint="Ask about messages in this account."
              disabled={loading} onSelect={() => { navigate.current = onOpenAssistant; }} />
          ) : (
            <Choice icon={MailPlus} title={loading ? 'Checking accounts…' : 'Add a mail account'}
              hint="Connect an inbox to ask about your mail."
              disabled={loading} onSelect={() => { navigate.current = onAddAccount; }} />
          )}
          <DropdownMenuSeparator className="mx-1" />
          <DropdownMenuLabel className="px-3 text-xs text-muted-foreground">Set up an agent</DropdownMenuLabel>
          <Choice icon={Laptop} title="On this Mac"
            hint="Choose a local model to keep your mail on this Mac."
            onSelect={() => void openNativeTool('setupModels')} />
          <Choice icon={Terminal} title="Claude Code"
            hint="Review access before connecting. Mail that Claude reads goes to Anthropic."
            onSelect={() => void openNativeTool('setupClaude')} />
          <Choice icon={Terminal} title="Codex"
            hint="Copy a setup prompt for mail search and reading."
            onSelect={() => { navigate.current = () => setCodexOpen(true); }} />
        </DropdownMenuContent>
      </DropdownMenu>
      {codexOpen && <Dialog open onOpenChange={setCodexOpen}><CodexSetupContent /></Dialog>}
    </>
  );
}
