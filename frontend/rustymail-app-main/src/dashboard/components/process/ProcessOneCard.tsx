// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Keep the message in the reader. The queue only needs the decision and its consequences.
import React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Archive, ArrowRightToLine, CircleHelp, Clock3, Folder, Forward, Reply, ReplyAll, Sparkles, Trash2, UserRoundPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { OUTCOME_LABELS, keyForAction, shortcutHint, type ProcessAction, type removalChoice } from './processLogic';
import type { Outcome, QueueItem } from './processTypes';

const ICONS = { respond: Reply, replyAll: ReplyAll, delegate: UserRoundPlus, defer: Clock3, file: Folder, forward: Forward, trash: Trash2 };
const ACTIONS: (Outcome | 'replyAll')[] = ['respond', 'replyAll', 'forward', 'delegate', 'defer', 'file', 'trash'];

interface ProcessOneCardProps {
  item: QueueItem;
  removal: ReturnType<typeof removalChoice>;
  onArchive: () => void;
  isBusy: boolean;
  onAction: (action: ProcessAction) => void;
}

const row = 'process-action h-8 w-full justify-start gap-2.5 px-2 font-normal [&_svg]:text-muted-foreground';
const shortcut = 'ml-auto font-sans text-xs text-muted-foreground';

const ProcessOneCard: React.FC<ProcessOneCardProps> = ({ item, isBusy, onAction, removal, onArchive }) => {
  const { outcome, reason } = item;
  const folder = item.folders[0];
  const archive = removal?.folder;
  const removing = outcome === 'trash';
  const deleting = removing && removal?.outcome === 'trash';
  const Icon = removing && archive ? Archive : ICONS[outcome];
  const suggestion = removing
    ? deleting ? 'Move to Trash' : 'Archive'
    : OUTCOME_LABELS[outcome];
  // Accepting a known folder files immediately. The File shortcut still lets
  // the user choose another destination. Delete always means Trash, even if
  // the user prefers Archive for suggestions.
  const alternatives = ACTIONS.filter(action => action !== outcome
    || (action === 'file' && folder) || (action === 'trash' && !deleting));
  const primaryKeys = alternatives.includes(outcome) ? 'Enter' : `Enter or ${shortcutHint(outcome)}`;
  const destination = removing ? archive?.folder : folder?.folder;

  const folderLabel = destination ? `${outcome === 'file' || removing ? 'Move to' : 'Suggested folder'} ${destination}` : '';
  const primaryLabel = [suggestion, folderLabel, primaryKeys].filter(Boolean).join(' · ');

  return (
    <div data-testid="process-card">
      <div className="process-suggestion mb-2 flex items-center justify-between px-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5 font-medium">
          <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden /> Suggested
        </span>
        {(reason || destination) && (
          <Popover>
            <PopoverTrigger aria-label="Why?" title="Why this suggestion?"
              className="flex items-center gap-1 rounded py-1 hover:text-foreground">
              <span>Why?</span><CircleHelp aria-hidden className="h-3.5 w-3.5" />
            </PopoverTrigger>
            <PopoverContent side="right" align="start" className="space-y-1.5 p-3 text-sm [overflow-wrap:anywhere]">
              <p className="font-medium">{suggestion}</p>
              {reason && <p>{reason}</p>}
              {folderLabel && <p>{folderLabel}</p>}
              {!removing && folder?.reason && <p className="text-xs text-muted-foreground">{folder.reason}</p>}
            </PopoverContent>
          </Popover>
        )}
      </div>
      <Button type="button" size="sm" title={primaryLabel} aria-label={primaryLabel} disabled={isBusy || (removing && !removal)}
        className={`process-action process-primary min-h-9 w-full justify-start px-2.5 text-left ${deleting ? 'bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300' : ''}`}
        onClick={() => onAction('accept')}>
        <Icon aria-hidden />
        <span>{suggestion}</span>
        <kbd className="ml-auto font-sans text-xs opacity-80">
          {outcome === 'forward' || outcome === 'respond' ? `${keyForAction(outcome)} · ↵` : 'Enter'}
        </kbd>
      </Button>
      {destination && (
        <p title={folderLabel} className="process-destination mt-2 flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
          <Folder aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{folderLabel}</span>
        </p>
      )}
      <div className="mt-3 space-y-0.5 border-t pt-2">
        {archive && !removing && (
          <Button size="sm" variant="ghost" className={row} aria-label="Archive" title={`Archive in ${archive.folder}`} disabled={isBusy} onClick={onArchive}>
            <Archive aria-hidden /> <span>Archive</span>
          </Button>
        )}
        {alternatives.map(action => {
          const ActionIcon = ICONS[action];
          const label = action === 'file' && outcome === 'file' ? 'Choose folder…' : OUTCOME_LABELS[action];
          return (
            <Button key={action} aria-label={label} title={`${label} (${shortcutHint(action)})`} size="sm" variant="ghost" className={row} disabled={isBusy} onClick={() => onAction(action)}>
              <ActionIcon aria-hidden /> <span>{label}</span>
              <kbd className={shortcut}>{keyForAction(action)}</kbd>
            </Button>
          );
        })}
      </div>
      <div className="mt-2 border-t pt-2">
        <Button size="sm" variant="ghost" className={row} aria-label="Skip" title={`Skip (${shortcutHint('skip')})`} disabled={isBusy} onClick={() => onAction('skip')}>
          <ArrowRightToLine aria-hidden /> <span>Skip</span>
          <kbd className={shortcut}>{keyForAction('skip')}</kbd>
        </Button>
      </div>
    </div>
  );
};

export default ProcessOneCard;
