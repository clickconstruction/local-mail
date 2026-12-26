// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The email list's two queries: one page of cached emails, and the account's cached folders.

import { useQuery } from '@tanstack/react-query';
import { API_BASE_URL } from '../../../config/api';
import { authFetch } from '../../api/authFetch';
import type { Account } from '../../../types';
import type { EmailListResponse } from './types';
import { useCachedFolders } from './useCachedFolders';
import { isSnoozedView } from '../snooze/snoozeState';
import { fetchSnoozed } from '../snooze/useSnoozes';

import { isInbox, type FocusRequest, type Section } from './inbox';

interface UseEmailListQueriesArgs {
  focus?: FocusRequest;
  currentAccount: Account | null;
  currentFolder: string;
  currentPage: number;
  pageSize: number;
}

export function useEmailListQueries({
  currentAccount,
  currentFolder,
  currentPage,
  pageSize,
  focus,
}: UseEmailListQueriesArgs) {
  const { data, isLoading, error, refetch, isFetching } = useQuery<EmailListResponse>({
    queryKey: ['emails', currentAccount?.id, currentFolder, focus ?? currentPage],
    // Keep expanded sections while a page changes, never across accounts or folders.
    placeholderData: (last, previous) => focus && last?.sections &&
      previous?.queryKey[1] === currentAccount?.id && previous?.queryKey[2] === currentFolder ? last : undefined,
    queryFn: async ({ signal }) => {
      if (!currentAccount) {
        throw new Error('No account selected');
      }
      if (focus) {
        const result = await authFetch(API_BASE_URL + '/dashboard/inbox/focus', {
          method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account_id: currentAccount.id, ...focus }),
        });
        if (!result.ok) throw new Error('Could not group this inbox.');
        const sections: Section[] = await result.json();
        return { sections, folder: currentFolder, emails: sections.flatMap(s => s.emails),
          count: sections.reduce((n, section) => n + section.count, 0) };
      }
      // The Snoozed list is this computer's own: no folder on the mail server holds it.
      if (isSnoozedView(currentFolder)) return fetchSnoozed(currentAccount.id);
      if (isInbox(currentFolder)) {
        // The Inbox comes as rows: a grouped sender is one row, made before the pages are cut.
        const response = await authFetch(
          `${API_BASE_URL}/dashboard/inbox/classic?account_id=${encodeURIComponent(currentAccount.id)}&page=${currentPage}&page_size=${pageSize}`,
          { signal });
        if (!response.ok) throw new Error('Failed to fetch emails');
        return { ...await response.json(), folder: currentFolder };
      }
      const offset = (currentPage - 1) * pageSize;
      const response = await authFetch(
        `${API_BASE_URL}/dashboard/emails?account_id=${encodeURIComponent(currentAccount.id)}&folder=${encodeURIComponent(currentFolder)}&limit=${pageSize}&offset=${offset}`
      );
      if (!response.ok) {
        throw new Error('Failed to fetch emails');
      }
      return response.json();
    },
    enabled: !!currentAccount,
    staleTime: 0, // Recheck local rows after changes in another view.
    // Poll every 5 seconds for Outbox (to catch rapid changes), 30 seconds for other folders
    refetchInterval: currentFolder === 'INBOX.Outbox' ? 5000 : 30000,
  });

  const { data: foldersData, isLoading: foldersLoading, error: foldersError, refetch: refetchFolders } =
    useCachedFolders(currentAccount?.id);

  return {
    data,
    isLoading,
    error,
    refetch,
    isFetching,
    foldersData,
    foldersLoading,
    foldersError,
    refetchFolders,
  };
}
