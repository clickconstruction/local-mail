// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/

import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Settings2, Sparkles, X } from 'lucide-react';
import { mailActions, openNativeTool } from '../nativeToolActions';
import { answerParts } from '../search/answerText';
import { mailPrompt, type AskSource } from './mailQuestion';
import { CodexSetup } from './CodexSetup';
import './AskPanel.css';

interface Props {
  scope: string;
  sources: AskSource[];
  onSource: (index: number, answer: string) => void;
  onReset: () => void;
  onClose: () => void;
}

export default function AskPanel({ scope, sources, onSource, onReset, onClose }: Props) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [settings, setSettings] = useState(false);
  const [draft, setDraft] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const check = async () => {
      try {
        const ready = await mailActions()?.postMessage({ op: 'askConfigured' });
        if (mounted.current) setConfigured(ready === true);
      } catch {
        if (mounted.current) setConfigured(false);
      }
    };
    void check();
    window.addEventListener('focus', check);
    return () => { mounted.current = false; window.removeEventListener('focus', check); };
  }, []);

  useEffect(() => {
    (input.current ?? panel.current)?.focus({ preventScroll: true });
  }, [configured, settings]);

  async function ask(value: string) {
    if (!value.trim() || busy || !configured || !sources.length) return;
    onReset();
    setQuestion(value);
    setBusy(true);
    setAnswer('');
    setError('');
    try {
      const prompt = await mailPrompt(sources, value);
      if (!mounted.current) return;
      const response = await mailActions()?.postMessage({ op: 'askLocal', prompt });
      if (typeof response !== 'string' || !response.trim()) throw new Error();
      setAnswer(response);
      setDraft('');
    } catch {
      setDraft(value);
      setError('Couldn’t get an answer. Check that the message is available and your local model is running.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="mail-ask" tabIndex={-1} ref={panel} aria-label="Ask about mail">
      <div className="flex items-center gap-2">
        <Sparkles size={15} aria-hidden className="ask-purple" />
        <strong className="font-semibold">{settings ? 'Agent settings' : configured === false ? 'Set up Ask' : scope}</strong>
        {configured && !settings && <span className="text-xs text-muted-foreground">On this Mac</span>}
        <span className="flex-1" />
        {configured && <button aria-label="Agent settings" title="Agent settings" aria-pressed={settings}
          className="ask-icon" onClick={() => setSettings(!settings)}><Settings2 size={16} /></button>}
        <button aria-label="Close Ask" title="Close Ask (Esc)" className="ask-icon" onClick={onClose}><X size={16} /></button>
      </div>
      {configured === null ? <p role="status">Checking local settings…</p> : !configured || settings ? (
        <>
          <p>Choose an assistant model in Settings → Models to answer questions on this Mac.</p>
          <div className="flex flex-wrap gap-2">
            <button className="ask-primary" onClick={() => void openNativeTool('setupModels')}>
              {configured ? 'Local model settings' : 'Set up on this Mac'}
            </button>
            <button className="ask-link" onClick={() => void openNativeTool('setupClaude')}>Claude Code setup</button>
            <CodexSetup className="ask-link" />
          </div>
          <p className="text-xs text-muted-foreground">Mail read by Claude Code goes to Anthropic. Mail read by Codex may go to OpenAI.</p>
        </>
      ) : !sources.length ? <p>Select a message or search for mail to ask a question.</p> : (
        <>
          <div aria-live="polite">
            {(busy || answer) && <p className="text-xs text-muted-foreground">{question}</p>}
            {busy && <p>Reading excerpts on this Mac…</p>}
            {error && <p>{error} <button className="ask-link" onClick={() => void openNativeTool('setupModels')}>Check Models</button></p>}
            {answer && <>
              <p className="whitespace-pre-wrap">{answerParts(answer, sources.length).map((part, i) =>
                part.source === null ? part.text : <button key={i} className="ask-ref"
                  title={sources[part.source - 1].subject} aria-label={'Show source ' + part.source}
                  onClick={() => onSource(part.source! - 1, answer)}>{part.text}</button>)}</p>
              <details className="mb-2">
                <summary className="cursor-pointer text-xs text-muted-foreground">Check answer against {sources.length === 1 ? 'original message' : sources.length + ' messages'}</summary>
                {sources.map((source, i) => <button key={i} className="ask-link block w-full truncate text-left"
                  onClick={() => onSource(i, answer)}>{i + 1}. {source.from} · {source.subject}</button>)}
              </details>
            </>}
          </div>
          <form onSubmit={e => { e.preventDefault(); void ask(draft); }}>
            <input ref={input} maxLength={500} value={draft} onChange={e => setDraft(e.target.value)} readOnly={busy}
              aria-label="Your question" placeholder={scope === 'This message' ? 'Ask about this message…' : 'Ask about these results…'} />
            <button className="ask-primary" disabled={busy || !draft.trim()} aria-label="Ask question"><ArrowUp size={16} /></button>
          </form>
          {!busy && !answer && <div className="mt-1 flex flex-wrap gap-1">
            {['What do I need to do?', 'Summarize'].map(q =>
              <button key={q} className="ask-link" onClick={() => void ask(q)}>{q}</button>)}
          </div>}
        </>
      )}
    </section>
  );
}
