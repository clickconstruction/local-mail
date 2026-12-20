// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// https://mozilla.org/MPL/2.0/

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { ToastAction } from '@/components/ui/toast';
import { toast } from '@/hooks/use-toast';
import { isTyping } from '../../utils/isTyping';
import { useDecide, useUndo } from '../process/useProcessQueue';
import { archiveFolder } from './mailFolders';
import { isTrashShortcut } from './rowSelection';
import type { Email } from './types';

interface Selection {
  accountId?: string;
  folder: string;
  folders: string[];
  uid?: number;
  messageId?: string | null;
  blocked: boolean;
  clear: () => void;
}

export function useTrashShortcut({ accountId, folder, folders, uid, messageId, blocked, clear }: Selection) {
  const list = useRef<HTMLDivElement>(null);
  const selectedRow = useRef<HTMLDivElement>(null);
  const current = useRef({ accountId, folder, uid });
  const busy = useRef(false);
  const last = useRef<number | undefined>(undefined);
  const decide = useDecide();
  const undo = useUndo();

  useLayoutEffect(() => {
    current.current = { accountId, folder, uid };
  }, [accountId, folder, uid]);
  useLayoutEffect(() => { last.current = undefined; }, [accountId, folder]);

  const restore = async (decisionId: number) => {
    if (busy.current || last.current !== decisionId) return;
    busy.current = true;
    try {
      const result = await undo.mutateAsync({ decisionId });
      if (!result.undone) throw new Error('The message could not be restored.');
      last.current = undefined;
      toast({ title: 'Message restored' });
    } catch (error) {
      toast({ title: 'Couldn’t undo the move', description: String(error), variant: 'destructive' });
    } finally { busy.current = false; }
  };

  // The button targets its own row, even when another message is open.
  async function move(target: number, id: string | null | undefined, archive = false) {
    if (busy.current || blocked || !accountId) return;
    busy.current = true;
    try {
      const destination = archive ? archiveFolder(folders) : undefined;
      if (archive && !destination) throw new Error('No unique Archive folder found. Use Move to folder to choose one.');
      if (destination === folder) throw new Error('This message is already archived.');
      const result = await decide.mutateAsync({
        account_id: accountId, folder, uids: [target],
        ...(destination ? { outcome: 'file' as const, to_folder: destination } : { outcome: 'trash' as const }),
      });
      if (accountId !== current.current.accountId || folder !== current.current.folder) return;
      if (target === current.current.uid) clear();
      // A move assigns a new UID. Undo locates the message by its Message-ID.
      const decisionId = id ? result.decision_ids[0] : undefined;
      last.current = decisionId;
      toast({
        title: `Moved to ${result.to_folder || destination || 'Trash'}`,
        action: decisionId != null ? (
          <ToastAction altText="Undo move (⌘Z)" title="Undo move (⌘Z)" onClick={() => void restore(decisionId)}>Undo</ToastAction>
        ) : undefined,
      });
    } catch (error) {
      toast({ title: archive ? 'Couldn’t archive' : 'Couldn’t move to Trash',
        description: error instanceof Error ? error.message : String(error), variant: 'destructive' });
    } finally {
      busy.current = false;
    }
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (blocked || !accountId || isTyping(event.target) || event.repeat || event.defaultPrevented ||
        event.isComposing || event.altKey || event.ctrlKey || event.shiftKey) return;
    const undoKey = event.metaKey && event.key.toLowerCase() === 'z';
    const archive = !event.metaKey && event.key.toLowerCase() === 'e';
    if (!undoKey && !archive && !isTrashShortcut(event)) return;
    // Mail remains mounted beneath other tabs. Undo also works after selection clears.
    if (!list.current?.getClientRects().length ||
        document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"], [data-dragging="true"]')) return;
    if (undoKey) {
      if (last.current == null) return;
      event.preventDefault();
      void restore(last.current);
      return;
    }
    const row = selectedRow.current;
    if (uid == null || !row?.getClientRects().length) return;
    if (event.target instanceof Element && !event.target.contains(row) &&
        !row.contains(event.target) && !event.target.closest('.message-reader')) return;
    event.preventDefault();
    void move(uid, messageId, archive);
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  return { list, selectedRow, trash: (email: Email) => move(email.uid, email.message_id) };
}
