// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The folder picker in the email list header, with cached counts and last-sync times.

import React from 'react';
import { SendHorizontal } from 'lucide-react';
import { hideEmptyOutbox, useOutbox } from '../scheduling/outbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Account } from '../../../types';
import { useOpenSent, type useMailFolders } from './useCachedFolders';
import { formatFolderName } from './format';
import type { CachedFolderDetail, CachedFoldersResponse } from './types';

// Keep the discovery action distinct from every real IMAP folder name.
const PATH_PREFIX = 'path:';

interface FolderSelectProps {
  findSent: ReturnType<typeof useMailFolders>['findSent'];
  findingSent: boolean;
  currentAccount: Account | null;
  currentFolder: string;
  setCurrentFolder: (folder: string) => void;
  foldersLoading: boolean;
  foldersData: CachedFoldersResponse | undefined;
  getFolderDetail: (folderName: string) => CachedFolderDetail | undefined;
  formatSyncTime: (timestamp: string | null) => string | null;
}

export const FolderSelect: React.FC<FolderSelectProps> = ({
  findSent,
  findingSent,
  currentAccount,
  currentFolder,
  setCurrentFolder,
  foldersLoading,
  foldersData,
  getFolderDetail,
  formatSyncTime,
}) => {
  const openSent = useOpenSent(currentAccount?.id, currentFolder, setCurrentFolder, findSent);
  const outbox = useOutbox();
  const label = (path: string) => outbox.count && path.toLowerCase() === 'outbox' ? 'IMAP Outbox' : path === foldersData?.sentPath ? 'Sent' : formatFolderName(path);
  return (
    <Select key={currentAccount?.id} value={PATH_PREFIX + currentFolder}
      onValueChange={value => {
        if (value === 'outbox') outbox.open();
        else if (value === 'discover') void openSent();
        else setCurrentFolder(value.slice(PATH_PREFIX.length));
      }}>
      <SelectTrigger
        aria-label={`Choose folder · ${label(currentFolder)}`}
        className="h-8 min-w-0 max-w-[180px] flex-1 justify-start gap-1 border-0 bg-transparent px-1 py-0 text-sm font-semibold
          focus:ring-0 focus:ring-offset-0 focus-visible:ring-2
          [&>span]:block [&>span]:truncate [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:opacity-60
          hover:[&>svg]:opacity-100 data-[state=open]:[&>svg]:opacity-100 motion-safe:[&>svg]:transition-opacity"
      >
        <SelectValue>{label(currentFolder)}</SelectValue>
      </SelectTrigger>
      <SelectContent align="start" side="bottom" collisionPadding={8}
        className="max-h-[min(80vh,var(--radix-select-content-available-height))] w-[min(19rem,90vw)] rounded-xl shadow-lg">
        {outbox.count > 0 && <SelectItem value="outbox" textValue="Outbox" className="rounded-md py-1 pl-7 text-[13px] [&>span:last-child]:flex-1">
          <span className={'flex items-center gap-2 ' + (outbox.attention ? 'text-amber-500' : 'text-primary')}>
            <SendHorizontal className="size-3.5" />Outbox<span className="ml-auto text-xs tabular-nums">{outbox.count}</span>
          </span>
        </SelectItem>}
        {foldersLoading ? (
          <SelectItem value={PATH_PREFIX + currentFolder} disabled>Loading folders...</SelectItem>
        ) : (foldersData?.folders && foldersData.folders.length > 0) ? (
          foldersData.folders.map((folder) => {
            const detail = getFolderDetail(folder);
            if (hideEmptyOutbox(detail, currentFolder, foldersData.folders)) return null;
            const syncTime = detail ? formatSyncTime(detail.last_sync) : null;
            return (
              <SelectItem key={folder} value={PATH_PREFIX + folder} textValue={label(folder)}
                className="rounded-md py-1 pl-7 text-[13px] focus:text-foreground [&>span:last-child]:min-w-0 [&>span:last-child]:flex-1">
                <span className="flex items-center gap-2">
                  <span className="flex-1 [overflow-wrap:anywhere]">{label(folder)}</span>
                  {detail && detail.total_messages > 0 && (
                    <span className="shrink-0 text-xs tabular-nums opacity-75">
                      {detail.cached_count !== detail.total_messages && `${detail.cached_count.toLocaleString()} / `}
                      {detail.total_messages.toLocaleString()}
                    </span>
                  )}
                  <span className="w-14 shrink-0 text-right text-[11px] opacity-75">{syncTime}</span>
                </span>
              </SelectItem>
            );
          })
        ) : (
          <SelectItem value={PATH_PREFIX + 'INBOX'}>Inbox</SelectItem>
        )}
        {!foldersLoading && !foldersData?.sentPath && (
          <SelectItem value="discover" disabled={findingSent}>{findingSent ? 'Finding Sent…' : 'Sent'}</SelectItem>
        )}
      </SelectContent>
    </Select>
  );
};
