// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The Process screen: the inbox worked through with one decision per mail. Mail
// from people is decided one at a time, automatic mail a sender at a time. Nothing
// is filed, sent or handed on until the owner accepts it, and the last decision can
// be undone.

import { NativeTools } from '../NativeTools';
import React, { useEffect, useRef, useState } from 'react';
import { Layers, Mail, SlidersHorizontal, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useAccount } from '@/contexts/AccountContext';
import { isTyping } from '../../utils/isTyping';
import EmailBody from '../EmailBody';
import { SendMailDialog } from '../SendMailDialog';
import { useShownMail } from '../emailList/useShownMail';
import { archiveFolder } from '../emailList/mailFolders';
import { useCachedFolders } from '../emailList/useCachedFolders';
import DecisionPanel, { type DecisionDetails, type PanelMode } from './DecisionPanel';
import type { PickedFolder } from './FolderPicker';
import ProcessBatches from './ProcessBatches';
import ProcessOneCard from './ProcessOneCard';
import PaneDivider from '../dashboard/PaneDivider';
import { useProcessWidth } from './useProcessWidth';
import './ProcessPanel.css';
import { actionForKey, archiveKey, PROCESS_WIDTH, removalChoice, replyAllRecipients, queueOrder, type ProcessAction } from './processLogic';
import { useProcessDecisions, type DecisionChoices } from './useProcessDecisions';
import { PROCESS_FOLDER, fetchMailText, useForgetFolder, useProcessQueue, type MailText } from './useProcessQueue';
import type { Outcome, QueueItem } from './processTypes';

type LaneTab = 'one' | 'batches';
const BATCH_APPROVE_KEY = 'a';

// A reply or a forward being written; once it is sent, `then` is carried out.
interface Compose {
  mode: 'reply' | 'forward';
  replyAll?: { to: string[]; cc: string[] };
  item: QueueItem;
  text: MailText;
  then: { outcome: Outcome } & DecisionChoices;
}

const suggestedFolder = (item: QueueItem): PickedFolder | null =>
  item.folders[0] ? { folder: item.folders[0].folder, isNew: false } : null;

// A key pressed on a focused button already presses that button.
const pressesAButton = (event: KeyboardEvent) =>
  event.key === 'Enter' && event.target instanceof HTMLElement && event.target.closest('button, a') !== null;

interface ProcessScreenProps {
  // Whether this screen is the one showing, so its keys only act then.
  isActive: boolean;
  // Takes an owner with no mail account yet to where one is added.
  onAddAccount: () => void;
}

const ProcessScreen: React.FC<ProcessScreenProps> = (props) => {
  const { currentAccount } = useAccount();
  return <AccountProcess key={currentAccount?.id} {...props} />;
};

const AccountProcess: React.FC<ProcessScreenProps> = ({ isActive, onAddAccount }) => {
  const { currentAccount } = useAccount();
  const accountId = currentAccount?.id;
  const { toast } = useToast();
  const { data: queue, isLoading, isError } = useProcessQueue(accountId);
  const { data: foldersData } = useCachedFolders(accountId);
  const allFolders = foldersData?.folders ?? [];
  const [archive, setArchive] = useState(() => accountId ? localStorage.getItem(archiveKey(accountId)) ?? '' : '');
  const destinations = allFolders.filter((name) => name.toUpperCase() !== PROCESS_FOLDER);
  const removal = removalChoice(archive, destinations);
  const chooseArchive = (folder: string) => {
    if (!accountId) return;
    localStorage.setItem(archiveKey(accountId), folder);
    setArchive(folder);
  };
  const { decide, undo, last, isBusy } = useProcessDecisions(accountId);
  const forgetFolder = useForgetFolder(accountId);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lane, setLane] = useState<LaneTab>('one');
  const [skipped, setSkipped] = useState<number[]>([]);
  const [panel, setPanel] = useState<PanelMode | null>(null);
  const [compose, setCompose] = useState<Compose | null>(null);
  const openingCompose = useRef(false);
  const firstBatchApprove = useRef<HTMLButtonElement>(null);

  const ordered = queueOrder(queue?.one_at_a_time ?? [], skipped);
  const item: QueueItem | undefined = ordered[0];
  const shownMail = useShownMail(item?.uid, item?.message_id);
  const batches = queue?.batches ?? [];
  const batchMails = batches.reduce((sum, batch) => sum + batch.items.length, 0);

  const openCompose = async (mode: Compose['mode'] | 'replyAll', mail: QueueItem, then: Compose['then']) => {
    if (!accountId || openingCompose.current) return;
    openingCompose.current = true;
    try {
      const text: MailText = await fetchMailText(accountId, PROCESS_FOLDER, mail.uid).catch(() => ({
        body_text: mail.preview,
        to_addresses: [],
      }));
      if (mode === 'replyAll') {
        const replyAll = replyAllRecipients(currentAccount.email_address, mail.from_address, text);
        if (!replyAll || (mail.message_id && mail.message_id !== text.message_id)) {
          toast({ title: 'Couldn’t verify the reply list', description: 'Try again or use Shift-R to reply only to the sender.' });
          return;
        }
        setCompose({ mode: 'reply', replyAll, item: mail, text, then });
      } else {
        setCompose({ mode, item: mail, text, then });
      }
    } finally {
      openingCompose.current = false;
    }
  };

  const act = (action: ProcessAction) => {
    if (action === 'undo') return void undo();
    if (!item || isBusy) return;
    const folder = suggestedFolder(item);
    switch (action) {
      case 'accept':
        if (item.outcome === 'trash') {
          if (removal) void decide([item], removal.outcome, { folder: removal.folder });
          return;
        }
        if (item.outcome === 'file' && folder) return void decide([item], 'file', { folder });
        return act(item.outcome);
      case 'file':
      case 'defer':
      case 'delegate':
        return setPanel(action);
      case 'respond':
      case 'replyAll':
        return void openCompose(action === 'replyAll' ? 'replyAll' : 'reply', item, { outcome: 'respond', folder });
      case 'forward':
        return void openCompose('forward', item, { outcome: 'forward', folder });
      case 'archive': {
        const path = archiveFolder(allFolders);
        if (path) void decide([item], 'file', { folder: { folder: path, isNew: false } });
        else toast({ title: 'No unique Archive folder found', description: 'Press M to choose a folder.' });
        return;
      }
      case 'trash':
        return void decide([item], 'trash', { folder: null });
      case 'skip':
        return setSkipped((current) => [...current.filter((uid) => uid !== item.uid), item.uid]);
    }
  };

  const confirmPanel = async (mode: PanelMode, details: DecisionDetails) => {
    if (!item) return;
    if (details.forwardFirst) {
      setPanel(null);
      return openCompose('forward', item, { outcome: 'delegate', ...details });
    }
    if (await decide([item], mode, details)) setPanel(null);
  };

  // Keys act on what is on screen, so they always see this render's state.
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.repeat || isBusy || openingCompose.current) return;
    if (panel || compose || isTyping(event.target) || pressesAButton(event)) return;
    // Includes the reader's separate composer, menus and the Why popover.
    if (document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"], [aria-modal="true"]')) return;
    const action = actionForKey(event.key, event);
    if (action === 'undo') {
      if (last) { event.preventDefault(); act('undo'); }
      return;
    }
    if (lane === 'batches') {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === BATCH_APPROVE_KEY) firstBatchApprove.current?.click();
      return;
    }
    if (action) {
      event.preventDefault();
      act(action);
    }
  };
  const latestOnKey = useRef(onKey);
  useEffect(() => {
    latestOnKey.current = onKey;
  });
  useEffect(() => {
    if (!isActive) return;
    const listener = (event: KeyboardEvent) => latestOnKey.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [isActive]);

  const showSettings = settingsOpen || !removal;
  const single = lane === 'one';
  const sizing = useProcessWidth(!!panel || showSettings || !accountId);
  const largeCounts = single && (String(ordered.length).length + String(batchMails).length > 5);
  const laneTab = (tab: LaneTab, label: string, count: number) => (
    <button
      type="button"
      title={`${label} · ${count}`} aria-label={`${label} ${count}`}
      className={`process-tab flex min-w-0 items-center gap-1.5 border-b-2 px-1 py-2 text-[13px] ${lane === tab ? 'border-primary font-medium' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
      aria-pressed={lane === tab}
      onClick={() => setLane(tab)}
    >
      {tab === 'one' ? <Mail aria-hidden className="process-tab-icon h-4 w-4 shrink-0" /> : <Layers aria-hidden className="process-tab-icon h-4 w-4 shrink-0" />}
      <span className="process-tab-label">{label}</span>
      <span className="process-count truncate text-xs tabular-nums text-muted-foreground" title={String(count)}>{count}</span>
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1" data-testid="process-screen">
      <div style={single ? { width: sizing.width } : undefined}
        className={`flex min-h-0 flex-col ${single ? 'process-panel shrink-0 bg-card' : 'mx-auto w-full max-w-4xl'}`}>
        <div className="process-tabs flex shrink-0 items-center gap-3 border-b px-3" data-large-counts={largeCounts}>
          {laneTab('one', 'Single', ordered.length)}
          {laneTab('batches', 'Batches', batchMails)}
          {accountId && (
            <button type="button" aria-label="Processing preferences" title="Processing preferences"
              aria-expanded={showSettings} disabled={!removal} onClick={() => setSettingsOpen(!settingsOpen)}
              className={`ml-auto shrink-0 rounded p-1.5 hover:bg-muted ${showSettings ? 'text-primary' : 'text-muted-foreground'}`}>
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
        <div className="process-content min-h-0 flex-1 overflow-y-auto p-3 [overflow-wrap:anywhere]">
          {accountId && showSettings && (
            <label className="mb-3 block max-w-sm space-y-1.5 border-b pb-3 text-xs text-muted-foreground">
              <span>For trash suggestions</span>
              <select
                className="block w-full rounded-md border bg-background p-1.5 text-foreground"
                value={archive}
                disabled={isBusy}
                onChange={(event) => chooseArchive(event.target.value)}
              >
                <option value="">Delete (move to Trash)</option>
                {!removal && <option disabled value={archive}>Choose another archive folder</option>}
                <optgroup label="Archive in">
                  {destinations.map((name) => <option key={name} value={name}>Archive in {name}</option>)}
                </optgroup>
              </select>
            </label>
          )}
          {!accountId && (
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>There is no mail to work through yet.</p>
              <Button size="sm" onClick={onAddAccount}>
                Add a mail account
              </Button>
            </div>
          )}
          {isLoading && <p className="text-sm text-muted-foreground">Reading the inbox…</p>}
          {isError && <p className="text-sm text-destructive">The inbox could not be read.</p>}
          {lane === 'one' && item && !panel && (
            <ProcessOneCard
              removal={removal}
              item={item}
              key={item.uid}
              isBusy={isBusy}
              onAction={act}
              onArchive={() => removal?.folder && void decide([item], 'file', { folder: removal.folder })}
            />
          )}
          {lane === 'one' && item && panel && (
            <DecisionPanel
              key={`${item.uid}-${panel}`}
              mode={panel}
              item={item}
              allFolders={allFolders}
              isBusy={isBusy}
              onConfirm={(details) => void confirmPanel(panel, details)}
              onCancel={() => setPanel(null)}
              onForgetFolder={() => item.from_address && forgetFolder.mutate(item.from_address)}
            />
          )}
          {lane === 'batches' && queue && batches.length === 0 && (
            <p className="text-sm text-muted-foreground">No automatic mail is waiting.</p>
          )}
          {lane === 'batches' && (
            <ProcessBatches
              batches={batches}
              removal={removal}
              allFolders={allFolders}
              isBusy={isBusy}
              firstApproveRef={firstBatchApprove}
              onForgetFolder={(batch) => forgetFolder.mutate(batch.key)}
              onApprove={({ batch, uids, outcome, folder, remember }) =>
                void decide(batch.items.filter((mail) => uids.includes(mail.uid)), outcome, { folder, remember })
              }
            />
          )}
        </div>
        {last && (
          <Button size="sm" variant="ghost" className="process-undo mx-2 mb-1 justify-start" aria-label={`Undo ${last.summary}`} title={`Undo ${last.summary} (Z)`} disabled={isBusy} onClick={() => act('undo')}>
            <Undo2 aria-hidden /> <span className="truncate">Undo {last.summary}</span>
            <kbd className="ml-auto text-xs text-muted-foreground">Z</kbd>
          </Button>
        )}
        {accountId && <NativeTools action="reviewMoves" />}
      </div>
      {single && (
        <PaneDivider {...sizing} label="Resize Process panel" maximum={PROCESS_WIDTH.max}
          reset={() => sizing.resize(PROCESS_WIDTH.initial, true)} />
      )}
      {lane === 'one' && queue && !item && (
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
          <p className="text-sm text-muted-foreground">Nothing left to decide one at a time.</p>
          {batchMails > 0 && <Button size="sm" variant="secondary" onClick={() => setLane('batches')}>Review batches</Button>}
        </div>
      )}
      {lane === 'one' && item && (
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
          <EmailBody
            currentFolder={PROCESS_FOLDER}
            selectedEmailContext={shownMail}
            unavailablePreview={
              <div className="max-w-xl space-y-2 p-5 [overflow-wrap:anywhere]">
                <p className="font-medium">{item.subject || '(No subject)'}</p>
                <p className="text-sm">{item.from_name || item.from_address}</p>
                <p>{item.preview}</p>
                <p className="text-sm text-muted-foreground">Only the saved preview is available.</p>
              </div>
            }
          />
        </div>
      )}
      {compose && (
        <SendMailDialog
          open
          onOpenChange={(open) => !open && setCompose(null)}
          accountEmail={currentAccount?.email_address}
          mode={compose.mode}
          replyAll={compose.replyAll}
          originalEmail={{
            subject: compose.item.subject,
            from_address: compose.item.from_address,
            from_name: compose.item.from_name,
            to_addresses: compose.text.to_addresses,
            body_text: compose.text.body_text,
          }}
          emailContext={{ uid: compose.item.uid, folder: PROCESS_FOLDER }}
          forwardTo={compose.then.followUp?.person_address}
          onSuccess={() => void decide([compose.item], compose.then.outcome, compose.then)}
        />
      )}
    </div>
  );
};

export default ProcessScreen;
