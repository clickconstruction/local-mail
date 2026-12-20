// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUp, ChevronRight, Copy, FolderInput, ListChecks, Loader2, Reply, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { isTyping } from '../../utils/isTyping';
import { mailActions, openNativeTool } from '../nativeToolActions';
import { CodexSetup } from '../ask/CodexSetup';
import { useCachedFolders } from '../emailList/useCachedFolders';
import { fetchMailText, useDecide } from '../process/useProcessQueue';
import { MAIL_SEARCH_QUERY_KEY } from '../search/useMailSearch';
import { agentContext, agentPrompt, mcpTask, parseAgentPlan, type AgentPlan, type Source } from './planning';

interface Props {
  account: string;
  folder: string;
  uid: number;
  messageId: string | null;
  source: Source;
  sender: string | null;
  onReply: (text: string) => void;
  onMoved: (name: string) => void;
}

const starters = [
  { icon: Reply, label: 'Draft reply', prompt: 'Draft a concise reply to the sender. ' },
  { icon: ListChecks, label: 'Create task', prompt: 'Create a task from the main request in this email. ' },
  { icon: FolderInput, label: 'Move email', prompt: 'Move this email to ' },
];
const field = 'w-full min-w-0 rounded-md border bg-background px-2.5 py-2 text-sm focus-visible:outline-primary';
const providers = [
  ['local', 'Ollama', 'On this Mac'],
  ['claude', 'Claude Code', 'MCP'],
  ['codex', 'Codex', 'MCP'],
  ['online', 'Claude API', 'Online'],
] as const;
type Provider = typeof providers[number][0];
const setupLink = 'rounded px-1 py-1 text-xs font-medium text-primary hover:underline';

export default function MessageAgent(props: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.metaKey || event.shiftKey || event.ctrlKey || event.altKey || event.key.toLowerCase() !== 'a'
        || event.repeat || event.defaultPrevented || event.isComposing || isTyping(event.target)
        || !trigger.current?.getClientRects().length
        || document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[aria-modal="true"]')) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger ref={trigger} title="Task agent (A)" aria-label="Task agent" aria-keyshortcuts="A"
        className="reader-tool mx-0.5 inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md bg-violet-500/10 px-2 text-sm font-medium text-violet-700 hover:bg-violet-500/20 dark:text-violet-300">
        <Sparkles aria-hidden size={16} /><span className="reader-agent-name">Agent</span>
      </DialogTrigger>
      {open && <AgentDialog {...props} close={() => setOpen(false)} />}
    </Dialog>
  );
}

// A new dialog for every invocation. A late model response can only update
// its own proposal. No model output is sent directly to an action endpoint.
function AgentDialog({ account, folder, uid, messageId, source, sender, onReply, onMoved, close }: Props & { close: () => void }) {
  const [mode, setMode] = useState<Provider>('local');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [instruction, setInstruction] = useState('');
  const [plan, setPlan] = useState<AgentPlan>();
  const [due, setDue] = useState('');
  const [destination, setDestination] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const active = useRef(true);
  const { toast } = useToast();
  const client = useQueryClient();
  const decide = useDecide();
  const { data } = useCachedFolders(plan?.action === 'move' ? account : undefined);
  const targets = (data?.folders || []).filter(name => name !== folder);
  const context = agentContext(source);
  const needsSetup = mode === 'local' && configured === false;
  const external = mode === 'codex' ? 'Codex' : mode === 'claude' ? 'Claude Code' : null;
  const canSubmit = instruction.trim() && (mode !== 'local' || configured !== null);

  useEffect(() => {
    active.current = true;
    const check = async () => {
      try { setConfigured(await mailActions()?.postMessage({ op: 'askConfigured' }) === true); }
      catch { setConfigured(false); }
    };
    void check();
    window.addEventListener('focus', check);
    return () => {
      active.current = false;
      window.removeEventListener('focus', check);
    };
  }, []);

  function edit(value: string) {
    setCopyState('idle');
    setInstruction(value);
    setPlan(undefined);
    setError('');
    setDestination('');
    setDue('');
  }

  async function propose() {
    if (busy || saving || !canSubmit) return;
    if (needsSetup) return openNativeTool('setupModels');
    setBusy(true);
    edit(instruction);
    try {
      // MCP clients initiate their own requests. Never route them to the Claude API.
      if (mode === 'codex' || mode === 'claude') {
        try {
          await navigator.clipboard.writeText(mcpTask(account, folder, uid, instruction));
          setCopyState('copied');
        } catch { setCopyState('manual'); }
        return;
      }
      const prompt = agentPrompt(context, instruction);
      const raw = await mailActions()?.postMessage({ op: 'ask', mode, prompt });
      setPlan(parseAgentPlan(String(raw)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t reach this agent. Check its settings and try again.');
    } finally { setBusy(false); }
  }

  async function apply() {
    if (saving || !plan || (plan.action !== 'task' && plan.action !== 'move')) return;
    const moving = plan.action === 'move';
    if (moving ? !targets.includes(destination) : !plan.title.trim()) return;
    setSaving(true);
    setError('');
    try {
      const current = await fetchMailText(account, folder, uid);
      if (!active.current) return;
      if (messageId && current.message_id !== messageId) throw new Error('This message changed. Open it again.');
      const result = await decide.mutateAsync({
        account_id: account, folder, uids: [uid],
        ...(moving ? { outcome: 'file' as const, to_folder: destination } : {
          outcome: 'defer' as const,
          follow_up: { title: plan.title.trim(), notes: plan.text.trim() || undefined, due_on: due || undefined },
        }),
      });
      if (moving) {
        onMoved(destination);
        void client.invalidateQueries({ queryKey: [MAIL_SEARCH_QUERY_KEY] });
      } else if (!result.follow_up_id) {
        throw new Error('Couldn’t confirm creation. Check Tasks before trying again.');
      }
      toast({ title: moving ? `Moved to ${destination}` : 'Added to Tasks' });
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t confirm the action. Check before retrying.');
    } finally { setSaving(false); }
  }

  return (
    <DialogContent className="max-h-[85vh] gap-3 overflow-y-auto p-5 sm:max-w-lg"
      onOpenAutoFocus={e => { e.preventDefault(); input.current?.focus(); }}>
      <DialogTitle className="flex items-center gap-2 text-base">
        <Sparkles size={17} aria-hidden className="text-primary" /> Task agent
        <kbd className="font-sans text-xs font-normal text-muted-foreground">A</kbd>
      </DialogTitle>
      <DialogDescription className="sr-only">Review an action for the selected email before applying it.</DialogDescription>
      <details className="min-w-0 rounded-md bg-muted/60 px-3 py-2 text-xs">
        <summary className="flex cursor-pointer items-center gap-2">
          <span className="min-w-0 flex-1">
            <strong className="block truncate text-sm font-medium">{context.subject}</strong>
            <span className="block truncate text-muted-foreground">{context.from}</span>
          </span>
          <span className="text-muted-foreground">Context</span><ChevronRight aria-hidden size={14} />
        </summary>
        <p className="mt-2 text-muted-foreground">{context.date} · This message only · No attachments</p>
        <p className="mt-1 max-h-36 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{context.text || 'No message text'}</p>
        {source.text.trim().length > 5000 && <p>First 5,000 characters shown and included.</p>}
      </details>
      <fieldset className="min-w-0 space-y-2" disabled={busy || saving}>
        <textarea ref={input} className={field + ' block resize-y'} rows={3} maxLength={800}
          aria-label="Agent instruction" placeholder="What should I do with this email?"
          value={instruction} onChange={e => edit(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            e.preventDefault();
            if (!e.repeat && !e.metaKey && !e.altKey && !e.ctrlKey) void propose();
          }} />
        {!plan && <div className="flex flex-wrap gap-1">
          {starters.map(({ icon: Icon, label, prompt }) => (
            <button key={label} type="button" className="flex items-center gap-1 rounded px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => { edit(prompt); input.current?.focus(); }}>
              <Icon size={14} aria-hidden />{label}
            </button>
          ))}
        </div>}
        <div role="group" aria-label="Agent provider" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 sm:grid-cols-4">
          {providers.map(([id, name, detail]) => (
            <button type="button" key={id} aria-pressed={mode === id}
              className="rounded-md px-1 py-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
              onClick={() => { if (id !== mode) { setMode(id); edit(instruction); } input.current?.focus(); }}>
              {name}<span className="block text-[11px] font-normal text-muted-foreground">{detail}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {mode === 'codex' ? <CodexSetup className={setupLink} />
            : mode === 'claude' ? <button type="button" className={setupLink} onClick={() => void openNativeTool('setupClaude')}>Claude Code setup</button>
            : <span className="text-xs text-muted-foreground">{needsSetup ? 'Choose a local model or another agent above.' : 'Enter to send · Shift+Enter for a new line'}</span>}
          {needsSetup ? <Button size="sm" onClick={() => void openNativeTool('setupModels')}>Set up Ollama</Button>
            : <Button size="sm" variant={plan ? 'secondary' : 'default'} disabled={!canSubmit}
              onClick={() => void propose()}>
              {busy ? <Loader2 className="animate-spin" /> : external ? <Copy /> : <ArrowUp />}
              {busy ? 'Working…' : external ? 'Copy task' : mode === 'online' ? 'Review request' : plan ? 'Try again' : 'Send'}
            </Button>}
        </div>
        {external && <p role="status" className="text-xs leading-5 text-muted-foreground">
          {copyState === 'manual' ? 'Select the task below and press ⌘C. ' : copyState === 'copied' ? 'Task copied. ' : 'Enter copies your instruction and a message reference. '}
          Paste in {external} to run it. Mail it reads may go to {mode === 'codex' ? 'OpenAI' : 'Anthropic'}.
        </p>}
        {copyState === 'manual' && <textarea readOnly aria-label="MCP task" className={field} rows={4}
          onFocus={e => e.target.select()} value={mcpTask(account, folder, uid, instruction)} />}
        {mode === 'online' && <p className="text-xs text-muted-foreground">Review the exact prompt before sharing it with Anthropic. API charges may apply.</p>}
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {plan && <div className="min-w-0 space-y-2 border-t pt-3 text-sm" aria-live="polite">
        {plan.action === 'answer' && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{plan.text}</p>}
        {plan.action === 'reply' && <>
          <label className="block">Reply to {sender || 'sender'}
            <textarea className={field + ' mt-1 block'} rows={5} value={plan.text} onChange={e => setPlan({ ...plan, text: e.target.value })} />
          </label>
          <Button size="sm" disabled={!sender || !plan.text.trim()} onClick={() => { close(); onReply(plan.text.trim()); }}>Open reply draft</Button>
        </>}
        {plan.action === 'task' && <>
          <input className={field} aria-label="Task title" disabled={saving} value={plan.title} onChange={e => setPlan({ ...plan, title: e.target.value })} />
          <textarea className={field} rows={2} aria-label="Task notes" disabled={saving} value={plan.text} onChange={e => setPlan({ ...plan, text: e.target.value })} />
          <label className="flex items-center gap-2">Due (optional)<input type="date" className="rounded border bg-background p-1" disabled={saving} value={due} onChange={e => setDue(e.target.value)} /></label>
          <p className="text-xs text-muted-foreground">Links this email to Tasks and marks it processed. Syncs to Todo Tooling if connected.</p>
          <Button size="sm" disabled={saving || !plan.title.trim()} onClick={() => void apply()}>{saving ? 'Creating…' : 'Create linked task'}</Button>
        </>}
        {plan.action === 'move' && <>
          <p className="[overflow-wrap:anywhere]">Move from {folder}{plan.folder && ` · Suggested folder: ${plan.folder}`}</p>
          <select className={field} aria-label="Destination folder" disabled={saving} value={destination} onChange={e => setDestination(e.target.value)}>
            <option value="">Choose destination…</option>
            {targets.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
          <Button size="sm" disabled={saving || !targets.includes(destination)} onClick={() => void apply()}>{saving ? 'Moving…' : 'Move this email'}</Button>
        </>}
      </div>}
    </DialogContent>
  );
}
