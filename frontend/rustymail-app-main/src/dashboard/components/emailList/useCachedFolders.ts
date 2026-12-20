// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { useToast } from '@/hooks/use-toast';
import { useEffect, useMemo, useRef } from 'react';
import { sentFolder } from '../folderTree/folderTree';
import { useQuery } from '@tanstack/react-query';
import { API_BASE_URL } from '../../../config/api';
import { authFetch } from '../../api/authFetch';
import type { CachedFoldersResponse } from './types';

export const CACHED_FOLDERS_QUERY_KEY = 'cached-folders';
const FOLDERS_FRESH_FOR_MS = 5 * 60 * 1000;

/** The account's folders as the local cache knows them (no IMAP connection needed). */
export function useCachedFolders(accountId: string | undefined) {
  return useQuery<CachedFoldersResponse>({
    queryKey: [CACHED_FOLDERS_QUERY_KEY, accountId],
    queryFn: async () => {
      const response = await authFetch(
        `${API_BASE_URL}/dashboard/cached-folders?account_id=${encodeURIComponent(accountId ?? '')}`
      );
      if (!response.ok) {
        throw new Error('Failed to fetch cached folders');
      }
      return response.json();
    },
    enabled: !!accountId,
    staleTime: FOLDERS_FRESH_FOR_MS,
  });
}

// A new account can spend a long time on Inbox before its Sent folder is
// cached. Discover the real name only when asked, scoped to that account.
export function useMailFolders(accountId: string | undefined) {
  const cached = useCachedFolders(accountId);
  const found = useQuery({
    queryKey: ['sent-folder', accountId],
    enabled: false,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!accountId) throw new Error('No account selected');
      const response = await authFetch(
        `${API_BASE_URL}/dashboard/folders?account_id=${encodeURIComponent(accountId)}`, { signal }
      );
      if (!response.ok) throw new Error('Could not list folders');
      const list = await response.json();
      if (list.account_id !== accountId || !Array.isArray(list.folders)) throw new Error('Unexpected folder list');
      return sentFolder(list.folders.map((name: string) => ({ name }))) ?? null;
    },
  });
  const data = useMemo(() => {
    const source = cached.data;
    if (!source && !found.data) return undefined;
    const details = source?.folder_details ?? [];
    const folders = source?.folders ?? [];
    const indexed = new Map(details.map(item => [item.name, item]));
    const names = [...new Set([...folders, ...indexed.keys()])];
    const sentPath = sentFolder(names.map(name => indexed.get(name) ?? { name })) ?? found.data ?? undefined;
    if (sentPath && !names.includes(sentPath)) names.push(sentPath);
    return {
      account_id: accountId ?? '', folders: names, sentPath,
      folder_details: names.map(name => indexed.get(name) ?? {
        name, total_messages: 0, unseen_messages: 0, cached_count: 0, last_sync: null,
      }),
    };
  }, [cached.data, found.data, accountId]);
  return { ...cached, data, findSent: found.refetch, findingSent: found.isFetching };
}

// The sidebar and the header must discover the same server folder. Ignore
// a delayed lookup after switching account, folder or navigation mode.
export function useOpenSent(accountId: string | undefined, currentFolder: string,
  setCurrentFolder: (folder: string) => void, findSent: ReturnType<typeof useMailFolders>['findSent']) {
  const { toast } = useToast();
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, [accountId, currentFolder]);

  return async () => {
    const token = ++request.current;
    const result = await findSent();
    if (request.current !== token) return;
    if (result.isError || !result.data) {
      toast({ title: result.isError ? 'Couldn’t check sent mail' : 'Sent folder not found',
        description: result.isError ? 'Check your connection and try again.' : 'Try again after this account finishes syncing.' });
      return;
    }
    setCurrentFolder(result.data);
  };
}
