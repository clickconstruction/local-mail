// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The folder tree beside the mail list: every folder of the chosen account, nested
// as its names nest, with unread counts.

import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { ChevronDown, ChevronRight, Folder, Inbox, Send, LoaderCircle } from 'lucide-react';
import { OutboxEntry } from '../scheduling/OutboxEntry';
import { useOutbox, hideEmptyOutbox } from '../scheduling/outbox';
import { useAccount } from '@/contexts/AccountContext';
import { useMailFolders, useOpenSent } from '../emailList/useCachedFolders';
import { INBOX, ancestorPaths, folderDelimiter, mailFolderTree, visibleRows } from './folderTree';
import { useCollapsedFolders } from './useCollapsedFolders';

// One level of nesting, in rem.
const INDENT_REM = 0.625;

interface FolderTreePaneProps {
  currentFolder: string;
  setCurrentFolder: (folder: string) => void;
}

const FolderTreePane: React.FC<FolderTreePaneProps> = ({ currentFolder, setCurrentFolder }) => {
  const { currentAccount } = useAccount();
  const { data, findSent, findingSent } = useMailFolders(currentAccount?.id);
  const openSent = useOpenSent(currentAccount?.id, currentFolder, setCurrentFolder, findSent);
  const { collapsed, toggle } = useCollapsedFolders();
  const { count } = useOutbox();
  const details = useMemo(() => data?.folder_details.filter(row =>
    !hideEmptyOutbox(row, currentFolder, data.folders)), [data, currentFolder]);
  const tree = useMemo(() => currentAccount ? mailFolderTree(details ?? [], data?.sentPath) : [],
    [details, data?.sentPath, currentAccount]);
  // The open folder is always in view, whatever was collapsed above it.
  const rows = useMemo(() => {
    const delimiter = folderDelimiter((details ?? []).map((folder) => folder.name));
    const closed = new Set(collapsed);
    for (const path of ancestorPaths(currentFolder, delimiter)) closed.delete(path);
    return visibleRows(tree, closed).map((row) => ({ ...row, isOpen: !closed.has(row.node.path) }));
  }, [tree, details, collapsed, currentFolder]);

  const sentIndex = rows.findIndex(({node}) => !node.path || node.path === data?.sentPath);
  // A header choice can select a folder outside the sidebar's viewport.
  const active = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [currentFolder, currentAccount?.id, rows.length]);

  return (
    <nav
      className="h-full w-full overflow-y-auto bg-card py-1 text-[13px] leading-5 [container-type:inline-size]"
      aria-label="Folders"
      data-testid="folder-tree"
    >
      {sentIndex < 0 && <OutboxEntry />}
      {rows.map(({ node, depth, isOpen }, index) => {
        const isCurrent = node.path === currentFolder;
        const unseen = isOpen ? node.unseen : node.unseenWithin;
        const isSent = !node.path || node.path === data?.sentPath;
        const pending = isSent && findingSent;
        const Icon = pending ? LoaderCircle : isSent ? Send : node.path === INBOX ? Inbox : Folder;
        return (
          <React.Fragment key={node.path}>
          {index === sentIndex && <OutboxEntry />}
          <div
            className={`flex items-center pr-2 ${isCurrent ? 'bg-primary/10 font-medium' : 'hover:bg-muted/50'}`}
            style={{ paddingLeft: `min(${depth * INDENT_REM + 0.375}rem, 25%)` }}
          >
            {node.children.length > 0 && (
              <button
                type="button"
                className="-ml-1 mr-0.5 grid h-6 w-5 shrink-0 place-items-center text-muted-foreground hover:text-foreground"
                aria-label={`${isOpen ? 'Close' : 'Open'} ${node.label}`}
                aria-expanded={isOpen}
                onClick={() => toggle(node.path)}
              >
                {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
            )}
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-1 py-0.5 text-left"
              ref={isCurrent ? active : undefined}
              aria-current={isCurrent ? 'page' : undefined}
              title={node.path || 'Find sent mail on this account'}
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={() => {
                if (!node.path) void openSent();
                else if (node.isFolder) setCurrentFolder(node.path);
                else toggle(node.path);
              }}
            >
              {node.children.length === 0 && (
                <Icon aria-hidden className={`h-3.5 w-3.5 shrink-0 text-muted-foreground ${pending ? 'animate-spin' : '[@container(max-width:93px)]:hidden'}`} />
              )}
              <span className="truncate">{count && node.path.toLowerCase() === 'outbox' ? 'IMAP Outbox' : node.label}</span>
              {unseen > 0 && <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">{unseen}</span>}
            </button>
          </div>
          </React.Fragment>
        );
      })}
    </nav>
  );
};

export default FolderTreePane;
