// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Putting a mail on the Tasks or the Waiting-for list from its row. The mail stays
// where it is unless a folder was chosen for it. The notice that says it is done
// carries an Undo, which takes the entry off its list and puts a moved mail back.

import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/hooks/use-toast';
import type { PickedFolder } from '../../process/FolderPicker';
import type { FollowUpInput } from '../../process/processTypes';
import { useDecide, useUndo } from '../../process/useProcessQueue';
import { SHORT_NOTICE_MS, UNDO_WINDOW_MS } from '../removalNotice';
import type { Email } from '../types';

// Defer puts the mail on Tasks; delegate on Waiting for (processor.rs, follow_up_kind).
export type FollowUpOutcome = 'defer' | 'delegate';

export interface FollowUpChoices {
  followUp: FollowUpInput;
  // Where the mail itself goes; left out, it stays where it is.
  folder?: PickedFolder | null;
  remember?: boolean;
}

const NO_SUBJECT = '(No subject)';
const subjectOf = (email: Email) => email.subject || NO_SUBJECT;
const reason = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);
const doneTitle = (outcome: FollowUpOutcome, followUp: FollowUpInput) =>
  outcome === 'defer' ? 'Added to Tasks' : `Waiting on ${followUp.person_name ?? 'someone'}`;

export function useFollowUpActions(accountId: string | undefined, folder: string) {
  const { toast } = useToast();
  const decide = useDecide();
  const undo = useUndo();

  const takeBack = async (decisionId: number | undefined, subject: string) => {
    try {
      if (decisionId === undefined) throw new Error('The server kept no record of it');
      await undo.mutateAsync({ decisionId });
      toast({ size: 'compact', duration: SHORT_NOTICE_MS, title: 'Undone', description: subject });
    } catch (error) {
      toast({ title: 'Undo Failed', description: reason(error, 'The entry could not be taken off its list'), variant: 'destructive' });
    }
  };

  /** Resolves to whether it was done. A refusal says why and changes nothing. */
  const keepTrack = async (email: Email, outcome: FollowUpOutcome, choices: FollowUpChoices): Promise<boolean> => {
    if (!accountId) return false;
    const subject = subjectOf(email);
    try {
      const decided = await decide.mutateAsync({
        account_id: accountId,
        folder,
        uids: [email.uid],
        outcome,
        to_folder: choices.folder?.folder,
        create_folder: choices.folder?.isNew,
        remember: choices.remember,
        follow_up: choices.followUp,
      });
      toast({
        size: 'compact',
        duration: UNDO_WINDOW_MS,
        title: doneTitle(outcome, choices.followUp),
        description: subject,
        action: <ToastAction altText="Undo" onClick={() => void takeBack(decided.decision_ids[0], subject)}>Undo</ToastAction>,
      });
      return true;
    } catch (error) {
      toast({ title: 'Not done', description: reason(error, 'The list could not be changed'), variant: 'destructive' });
      return false;
    }
  };

  /** One press: the mail's subject becomes the task, with nothing more asked. */
  const addToTasks = (email: Email) => keepTrack(email, 'defer', { followUp: { title: subjectOf(email) } });

  return { addToTasks, keepTrack, isBusy: decide.isPending };
}
