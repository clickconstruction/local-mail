// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The card in the reader's bottom right corner. A mail open for five seconds gets
// the offer; a press on Suggest asks the model on this Mac, and the answer comes
// with one button that does it. Nothing is asked of the model, and nothing is done
// to the mail, without a press.

import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { mailActions, openNativeTool } from '../nativeToolActions';
import { useSmartSuggest } from '../../hooks/useSmartSuggest';
import { NEXT_ACTIONS, SUGGEST_AFTER_MS, parseSuggestion, suggestionPrompt, type NextAction, type Suggestion } from './smartSuggest';

export type PressableAction = Exclude<NextAction, 'none'>;

interface SmartSuggestProps {
  subject: string;
  from: string;
  date: string;
  /** The mail's words, read when the owner asks. */
  read: () => string;
  /** Something else has the corner or the keys: Ask, or a compose window. */
  held: boolean;
  act: (action: PressableAction) => void;
}

type Stage =
  | { at: 'waiting' | 'offer' | 'thinking' | 'setup' | 'failed' | 'closed' }
  // No suggestion means the model answered off the form: its own words are shown.
  | { at: 'answer'; suggestion: Suggestion | null; words: string };

const primary = 'inline-flex h-8 items-center rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const quiet = 'inline-flex h-8 items-center rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const SmartSuggestCard: React.FC<SmartSuggestProps> = ({ subject, from, date, read, held, act }) => {
  const [on, setOn] = useSmartSuggest();
  const { toast } = useToast();
  const [stage, setStage] = useState<Stage>({ at: 'waiting' });
  const native = mailActions();
  const waiting = stage.at === 'waiting';

  useEffect(() => {
    if (!on || !native || held || !waiting) return;
    const timer = window.setTimeout(() => setStage({ at: 'offer' }), SUGGEST_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [on, native, held, waiting]);

  // An answer that comes back after the card was closed is dropped.
  const asked = useRef(0);
  const suggest = async () => {
    const mine = ++asked.current;
    const land = (next: Stage) => setStage((now) => (asked.current === mine && now.at === 'thinking' ? next : now));
    setStage({ at: 'thinking' });
    try {
      if ((await native?.postMessage({ op: 'askConfigured' })) !== true) return land({ at: 'setup' });
      const words = await native?.postMessage({ op: 'askLocal', prompt: suggestionPrompt({ subject, from, date, text: read() }) });
      if (typeof words !== 'string' || !words.trim()) throw new Error('No answer');
      land({ at: 'answer', suggestion: parseSuggestion(words), words: words.trim().slice(0, 320) });
    } catch {
      land({ at: 'failed' });
    }
  };

  if (!on || !native || held || waiting || stage.at === 'closed') return null;

  const close = () => setStage({ at: 'closed' });
  const turnOff = () => {
    setOn(false);
    toast({ size: 'compact', duration: 4000, title: 'Smart suggest is off', description: 'The sparkle above a mail turns it on' });
  };
  const suggestion = stage.at === 'answer' ? stage.suggestion : null;
  const press = suggestion ? NEXT_ACTIONS[suggestion.action].press : null;
  const title = {
    offer: 'Suggest a next action?',
    thinking: 'Reading this mail…',
    setup: 'Smart suggest needs a model',
    failed: 'Couldn’t get a suggestion',
    answer: suggestion ? NEXT_ACTIONS[suggestion.action].label : 'Suggestion',
  }[stage.at as Exclude<Stage['at'], 'waiting' | 'closed'>];
  const detail = stage.at === 'answer' ? suggestion?.why || (suggestion ? '' : stage.words)
    : stage.at === 'setup' ? 'Choose an assistant model in Settings → Models. Mail is read on this Mac.'
    : stage.at === 'failed' ? 'Check that your local model is running.'
    : '';

  return (
    <aside aria-label="Smart suggest" data-testid="smart-suggest"
      className="absolute bottom-3 right-3 z-20 w-[19rem] max-w-[calc(100%-1.5rem)] rounded-xl border border-primary/30 bg-card py-1.5 pl-3 pr-1.5 text-sm shadow-lg animate-in fade-in slide-in-from-bottom-2">
      <div role="status" className="flex items-center gap-2">
        <Sparkles aria-hidden className={'h-4 w-4 shrink-0 text-primary ' + (stage.at === 'thinking' ? 'animate-pulse' : '')} />
        <span className="min-w-0 flex-1 truncate font-medium">
          {stage.at === 'answer' && suggestion && <span className="font-normal text-muted-foreground">Suggested: </span>}
          {title}
        </span>
        <button type="button" aria-label="Close" title="Close" onClick={close}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <X aria-hidden className="h-4 w-4" />
        </button>
      </div>
      {detail && <p className="mt-0.5 line-clamp-4 pr-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">{detail}</p>}
      {stage.at !== 'thinking' && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1 pb-0.5">
          {stage.at === 'offer' && <button type="button" className={primary} onClick={() => void suggest()}>Suggest</button>}
          {stage.at === 'answer' && suggestion && press && (
            <button type="button" className={primary} onClick={() => { act(suggestion.action as PressableAction); close(); }}>{press}</button>
          )}
          {stage.at === 'setup' && <button type="button" className={primary} onClick={() => void openNativeTool('setupModels')}>Set up</button>}
          {stage.at === 'failed' && <>
            <button type="button" className={primary} onClick={() => void suggest()}>Try again</button>
            <button type="button" className={quiet} onClick={() => void openNativeTool('setupModels')}>Check Models</button>
          </>}
          {stage.at === 'answer' && <span className="px-1 text-xs text-muted-foreground">Read on this Mac</span>}
          <span className="flex-1" />
          {stage.at !== 'answer' && <button type="button" className={quiet} onClick={turnOff}>Turn off</button>}
        </div>
      )}
    </aside>
  );
};

export default SmartSuggestCard;
