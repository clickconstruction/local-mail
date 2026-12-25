// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The email list's server actions: reauthorize, sync, download, delete and move.
// Deleting moves a mail to the account's trash folder, where it can be put back;
// only a mail already there is deleted for good, and only after a confirmation.

import React, { useEffect, useRef } from 'react';
import { API_BASE_URL } from '../../../config/api';
import { authFetch, downloadWithAuth } from '../../api/authFetch';
import { accountsApi } from '../../api/accounts';
import { useToast } from '../../../hooks/use-toast';
import type { Account } from '../../../types';
import type { Decided } from '../process/processTypes';
import { useDecide, useUndo } from '../process/useProcessQueue';
import { isAlreadyInTrash, nextAfterRemoval } from './removal';
import { showDeletedNotice, showPutBackNotice, showPuttingBackNotice } from './removalNotice';
import { NOT_IN_A_LIST, type Email, type EmailContext } from './types';

// How long a mail an Undo put back may take to show in the list and still be reopened.
const REOPEN_WAIT_MS = 15000;

interface UseEmailActionsArgs {
  currentAccount: Account | null;
  currentFolder: string;
  toast: ReturnType<typeof useToast>['toast'];
  refetch: () => unknown;
  selectedEmail: Email | null;
  setSelectedEmail: (email: Email | null) => void;
  /** UID of the mail open in the reading pane. */
  selectedUid?: number;
  /** The rows on screen, in order. */
  visibleEmails: readonly Email[];
  /** Where the first row sits in its folder's list, or null when the rows are not one list. */
  firstRowIndex: number | null;
  /** Take a row out of the list before the server has answered, and put it back. */
  hideEmail: (uid: number) => void;
  showEmail: (uid: number) => void;
  onEmailSelect?: (context: EmailContext | undefined) => void;
  setFolderMovePopup: (popup: { email: Email; x: number; y: number } | null) => void;
}

export function useEmailActions({
  currentAccount,
  currentFolder,
  toast,
  refetch,
  selectedEmail,
  setSelectedEmail,
  selectedUid,
  visibleEmails,
  firstRowIndex,
  hideEmail,
  showEmail,
  onEmailSelect,
  setFolderMovePopup,
}: UseEmailActionsArgs) {
  const decide = useDecide();
  const undo = useUndo();
  // What is open when a server answer arrives, which can be after the owner moved on.
  const open = useRef({ selectedUid, selectedEmail });
  useEffect(() => {
    open.current = { selectedUid, selectedEmail };
  });

  // A mail an Undo put back, waiting to be opened once the list shows it again.
  const awaited = useRef<{ messageId: string; until: number } | null>(null);
  const reopenWhenListed = (messageId: string | null | undefined) => {
    awaited.current = messageId ? { messageId, until: Date.now() + REOPEN_WAIT_MS } : null;
  };
  useEffect(() => {
    const wanted = awaited.current;
    if (!wanted) return;
    if (Date.now() > wanted.until) {
      awaited.current = null;
      return;
    }
    const at = visibleEmails.findIndex((mail) => mail.message_id === wanted.messageId);
    if (at === -1) return;
    awaited.current = null;
    const mail = visibleEmails[at];
    onEmailSelect?.({
      uid: mail.uid,
      message_id: mail.message_id,
      index: firstRowIndex === null ? NOT_IN_A_LIST : firstRowIndex + at,
    });
  }); // every render: the list can already hold the mail when the Undo finishes

  const handleReauthorize = async () => {
    try {
      const { authorization_url } = await accountsApi.getMicrosoftAuthUrl();
      window.location.href = authorization_url;
    } catch (error: any) {
      toast({
        title: 'OAuth Error',
        description: error.message || 'Failed to initiate Microsoft sign-in',
        variant: 'destructive',
      });
    }
  };

  const handleSync = async () => {
    if (!currentAccount) {
      toast({
        title: "No Account Selected",
        description: "Please select an account before syncing.",
        variant: "destructive",
      });
      return;
    }

    try {
      toast({
        title: "Syncing...",
        description: `Starting sync for ${currentAccount.email_address}`,
      });

      const response = await authFetch(`${API_BASE_URL}/dashboard/sync/trigger?account_id=${encodeURIComponent(currentAccount.id)}`, {
        method: 'POST',
      });

      if (response.ok) {
        toast({
          title: "Sync Started",
          description: "Email sync is running in the background. This may take a few moments.",
        });
        // Wait a moment then refetch
        setTimeout(() => refetch(), 2000);
      } else {
        const errorText = await response.text();
        toast({
          title: "Sync Failed",
          description: errorText || "Failed to start email sync",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Failed to trigger sync:', error);
      toast({
        title: "Sync Error",
        description: error instanceof Error ? error.message : "An unknown error occurred",
        variant: "destructive",
      });
    }
  };

  const downloadAttachment = async (messageId: string, filename: string) => {
    if (!currentAccount) return;

    try {
      const url = `${API_BASE_URL}/dashboard/attachments/${encodeURIComponent(messageId)}/${encodeURIComponent(filename)}?account_id=${encodeURIComponent(currentAccount.id)}`;
      await downloadWithAuth(url, filename);
    } catch (error) {
      console.error('Error downloading attachment:', error);
      toast({
        title: "Download Failed",
        description: "Failed to download attachment",
        variant: "destructive",
      });
    }
  };

  const subjectOf = (email: Email) => email.subject || '(No subject)';

  // Takes the mail out of the list at once and opens the mail that takes its place.
  // The function it returns puts things back when the server refuses.
  const leaveList = (email: Email) => {
    const wasOpen = open.current.selectedUid === email.uid;
    const next = wasOpen ? nextAfterRemoval(visibleEmails, email.uid) : undefined;
    hideEmail(email.uid);
    if (open.current.selectedEmail?.uid === email.uid) setSelectedEmail(null);
    if (wasOpen) {
      onEmailSelect?.(next ? {
        uid: next.mail.uid,
        message_id: next.mail.message_id,
        index: firstRowIndex === null ? NOT_IN_A_LIST : firstRowIndex + next.position,
      } : undefined);
    }
    const back = () => {
      showEmail(email.uid);
      // Reopen it only if the reader is still where this removal left it.
      if (wasOpen && open.current.selectedUid === next?.mail.uid) {
        onEmailSelect?.({ uid: email.uid, message_id: email.message_id, index: NOT_IN_A_LIST });
      }
    };
    // After an Undo the mail is back under a new UID, so it is found by its
    // Message-ID once the list has it again.
    back.reopen = () => {
      if (wasOpen && open.current.selectedUid === next?.mail.uid) reopenWhenListed(email.message_id);
    };
    return back;
  };

  // Undo. The press can come before the server has answered the move, so it waits
  // for that answer first. A move that failed has nothing to put back.
  const putBack = async (moved: Promise<Decided>, email: Email, reopen: () => void) => {
    const working = showPuttingBackNotice(toast, subjectOf(email));
    let decisionId: number | undefined;
    try {
      decisionId = (await moved).decision_ids[0];
    } catch {
      working.dismiss();
      return;
    }
    try {
      if (decisionId === undefined) throw new Error('The server kept no record of the move');
      await undo.mutateAsync({ decisionId });
      showEmail(email.uid);
      reopen();
      showPutBackNotice(toast, subjectOf(email));
    } catch (error) {
      toast({
        title: 'Undo Failed',
        description: error instanceof Error ? error.message : 'The mail could not be put back',
        variant: 'destructive',
      });
    }
  };

  // Only for a mail already in the trash folder: there is nowhere left to move it.
  const deleteForGood = async (email: Email) => {
    if (!currentAccount) return;
    if (!window.confirm(`Permanently delete "${subjectOf(email)}"? This cannot be undone.`)) {
      return;
    }
    const back = leaveList(email);
    try {
      const response = await authFetch(`${API_BASE_URL}/dashboard/emails/delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          folder: currentFolder,
          uids: [email.uid],
          account_email: currentAccount.email_address
        })
      });

      if (response.ok) {
        toast({
          title: "Email Deleted",
          description: "The email has been deleted permanently.",
        });
        refetch();
      } else {
        back();
        const errorData = await response.json().catch(() => null);
        toast({
          title: "Delete Failed",
          description: errorData?.error || "Failed to delete email",
          variant: "destructive",
        });
      }
    } catch (error) {
      back();
      console.error('Error deleting email:', error);
      toast({
        title: "Delete Error",
        description: error instanceof Error ? error.message : "An unknown error occurred",
        variant: "destructive",
      });
    }
  };

  /**
   * Moves a mail to the trash folder, from its row's button or the delete key.
   * The row leaves and the notice with its Undo shows at once; the server is asked
   * meanwhile, and a refusal puts everything back.
   */
  const removeEmail = async (email: Email) => {
    if (!currentAccount) return;
    const back = leaveList(email);
    const moved = decide.mutateAsync({
      account_id: currentAccount.id,
      folder: currentFolder,
      uids: [email.uid],
      outcome: 'trash',
    });
    let undoing = false;
    const notice = showDeletedNotice(toast, subjectOf(email), () => {
      undoing = true;
      void putBack(moved, email, back.reopen);
    });
    try {
      await moved;
    } catch (error) {
      back();
      // The Undo was pressed first: the mail never moved, which is what was asked.
      if (undoing) return;
      notice.dismiss();
      if (isAlreadyInTrash(error)) {
        return void deleteForGood(email);
      }
      toast({
        title: 'Delete Failed',
        description: error instanceof Error ? error.message : 'The mail could not be moved to the trash folder',
        variant: 'destructive',
      });
    }
  };

  const handleDeleteEmail = (email: Email, event: React.MouseEvent) => {
    // Prevent the click from triggering email selection
    event.stopPropagation();
    void removeEmail(email);
  };

  const handleMoveToFolder = async (email: Email, targetFolder: string) => {
    setFolderMovePopup(null); // Close popup immediately

    if (!currentAccount) {
      toast({
        title: "Error",
        description: "No account selected",
        variant: "destructive",
      });
      return;
    }

    if (targetFolder === currentFolder) {
      toast({
        title: "Notice",
        description: "Email is already in this folder",
      });
      return;
    }

    try {
      const response = await authFetch(`${API_BASE_URL}/dashboard/emails/move`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          account_id: currentAccount.id,
          uid: email.uid,
          from_folder: currentFolder,
          to_folder: targetFolder
        })
      });

      const data = await response.json();

      if (response.ok) {
        toast({
          title: "Success",
          description: `Email moved to ${targetFolder}`,
        });
        // Refetch to update the list
        refetch();
      } else {
        const errorData = await response.json().catch(() => ({ error: 'Failed to parse error' }));
        toast({
          title: "Error",
          description: errorData.error || "Failed to move email",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Error moving email:', error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "An unknown error occurred",
        variant: "destructive",
      });
    }
  };

  return {
    handleReauthorize,
    handleSync,
    downloadAttachment,
    handleDeleteEmail,
    removeEmail,
    leaveList,
    handleMoveToFolder,
  };
}
