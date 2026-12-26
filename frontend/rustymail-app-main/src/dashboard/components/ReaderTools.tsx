// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import React, { useEffect, useRef, useState } from 'react';
import { AppWindow, Clock, Code, FileText, Forward, Image, Maximize, Printer, Reply, Shield, ShieldCheck, ShieldOff, Sparkles, type LucideIcon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { READING_MODES, type ReadingMode } from './reader/readingMode';

type Mode = 'window' | 'fullscreen' | 'print';
type Bridge = { postMessage: (payload: Record<string, unknown>) => Promise<unknown> };
interface Props {
  subject: string;
  from: string;
  to: string;
  date: string;
  html: HTMLElement | null;
  text: string;
  formatted: boolean;
  toggleFormat?: () => void;
  showImages?: () => void;
  readingMode: ReadingMode;
  chooseReadingMode: (mode: ReadingMode) => void;
  /** Smart suggest's switch, in the readers that offer it. */
  smartSuggest?: { on: boolean; toggle: () => void };
  reply: () => void;
  forward: () => void;
  /** Opens the snooze picker, where the open mail can be snoozed. */
  snooze?: () => void;
}

// Copy only the sanitized message. Never request another image when opening or printing.
// Transfer already visible pixels when WebKit lets us read them, otherwise use alt text.
function snapshot(body: HTMLElement) {
  const copy = body.cloneNode(true) as HTMLElement;
  const originals = body.querySelectorAll('img');
  copy.querySelectorAll('img').forEach((img, i) => {
    const source = originals[i];
    img.removeAttribute('data-auth-src');
    img.removeAttribute('src');
    if (source.complete && source.naturalWidth && source.naturalHeight) {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1600 / Math.max(source.naturalWidth, source.naturalHeight));
      canvas.width = Math.max(1, Math.round(scale * source.naturalWidth));
      canvas.height = Math.max(1, Math.round(scale * source.naturalHeight));
      try {
        const context = canvas.getContext('2d');
        if (context) {
          context.drawImage(source, 0, 0, canvas.width, canvas.height);
          img.src = canvas.toDataURL();
          return;
        }
      } catch { /* External pixels are unavailable. Keep the label instead. */ }
    }
    img.replaceWith(document.createTextNode(img.alt || '[Image omitted]'));
  });
  return copy.innerHTML;
}

function Tool({ label, icon: Icon, run, disabled, always = false }: {
  label: string; icon: LucideIcon; run: () => void; disabled?: boolean; always?: boolean;
}) {
  return (
    <button type="button" title={label} aria-label={label} onClick={run} disabled={disabled}
      className="reader-tool inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">
      <Icon aria-hidden className="h-4 w-4 shrink-0" />
      <span className={always ? 'reader-action-name' : 'reader-tool-name'}>{label}</span>
    </button>
  );
}

const MODE_ICONS: Record<ReadingMode, LucideIcon> = { full: ShieldOff, safe: Shield, 'very-safe': ShieldCheck };

// Three presses side by side, one of them on: how every mail opens. The mode in
// use shows its name; the other two show it when pointed at.
function ReadingModeSwitch({ mode, choose }: { mode: ReadingMode; choose: (mode: ReadingMode) => void }) {
  return (
    <div role="radiogroup" aria-label="Reading mode" className="inline-flex h-8 shrink-0 items-center rounded-md border p-0.5">
      {READING_MODES.map((choice) => {
        const Icon = MODE_ICONS[choice.mode];
        const on = choice.mode === mode;
        return (
          <button key={choice.mode} type="button" role="radio" aria-checked={on}
            aria-label={`${choice.label} reading mode`} title={`${choice.label}: ${choice.hint}`}
            onClick={() => { if (!on) choose(choice.mode); }}
            className={'inline-flex h-full items-center gap-1.5 rounded px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring '
              + (on ? 'bg-primary font-medium text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
            <Icon aria-hidden className="h-4 w-4 shrink-0" />
            {on && <span>{choice.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default function ReaderTools(props: Props) {
  const bridge = (window as Window & { webkit?: { messageHandlers?: { mailActions?: Bridge } } }).webkit?.messageHandlers?.mailActions;
  const [busy, setBusy] = useState(false);
  const tools = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const open = async (mode: Mode) => {
    if (!bridge || busy || (props.formatted && !props.html)) return;
    setBusy(true);
    try {
      const printText = props.formatted ? props.html?.innerText.trim() || props.text : props.text;
      if (mode === 'print' && !printText.trim()) {
        toast({ title: 'This message has no printable text.' });
        return;
      }
      await bridge.postMessage({ op: 'reader', mode, subject: props.subject, from: props.from,
        to: props.to, date: props.date, formatted: props.formatted, printText,
        content: mode === 'print' ? printText : props.formatted && props.html ? snapshot(props.html) : props.text });
    } catch {
      toast({ title: 'Couldn’t prepare the message', description: 'Try again, or switch to Plain text.', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!bridge) return;
    const onKey = (event: KeyboardEvent) => {
      if (!event.metaKey || event.key.toLowerCase() !== 'p' || event.shiftKey || event.altKey ||
          !tools.current?.getClientRects().length || document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      void open('print');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const disabled = busy || (props.formatted && !props.html);
  return (
    <div role="group" aria-label="Message actions" ref={tools} className="reader-tools flex shrink-0 flex-wrap items-center gap-0.5 border-b px-2 py-1.5">
      <Tool icon={Reply} label="Reply" run={props.reply} />
      <Tool icon={Forward} label="Forward" run={props.forward} />
      {props.snooze && <Tool icon={Clock} label="Snooze" run={props.snooze} />}
      {props.toggleFormat && <Tool icon={props.formatted ? FileText : Code} label={props.formatted ? 'Plain text' : 'HTML'} run={props.toggleFormat} />}
      {props.showImages && <Tool icon={Image} label="Show images" run={props.showImages} />}
      <span className="flex-1" />
      {bridge && props.smartSuggest && (
        <button type="button" aria-label="Smart suggest" aria-pressed={props.smartSuggest.on} onClick={props.smartSuggest.toggle}
          title={props.smartSuggest.on
            ? 'Smart suggest is on: a mail open for 5 seconds gets an offer to suggest a next action. Press to turn it off.'
            : 'Smart suggest is off. Press to turn it on.'}
          className={'inline-flex h-8 w-8 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:ring-ring '
            + (props.smartSuggest.on ? 'bg-primary/15 text-primary hover:bg-primary/25' : 'text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground hover:opacity-100')}>
          <Sparkles aria-hidden className="h-4 w-4" />
        </button>
      )}
      <ReadingModeSwitch mode={props.readingMode} choose={props.chooseReadingMode} />
      {bridge && <>
        <Tool icon={AppWindow} label="Pop out" run={() => open('window')} disabled={disabled} always />
        <Tool icon={Maximize} label="Full screen" run={() => open('fullscreen')} disabled={disabled} always />
        <Tool icon={Printer} label="Print" run={() => open('print')} disabled={disabled} always />
      </>}
    </div>
  );
}
