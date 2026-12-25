// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The folder tree beside the mail list: every folder of the chosen account, nested
// as its names nest, with unread counts.

import React, { useMemo } from 'react';
import { ChevronDown, ChevronRight, ChevronsLeft, Folder, Inbox } from 'lucide-react';
import { useAccount } from '@/contexts/AccountContext';
import { useCachedFolders } from '../emailList/useCachedFolders';
import { INBOX, ancestorPaths, folderDelimiter, folderTree, visibleRows } from './folderTree';
import { useCollapsedFolders } from './useCollapsedFolders';
import { SnoozedFolderRow } from '../snooze/SnoozedEntries';

// One level of nesting, in rem.
const INDENT_REM = 0.875;

interface FolderTreePaneProps {
  currentFolder: string;
  setCurrentFolder: (folder: string) => void;
  /** A width someone chose by dragging, in pixels. Without one the pane sizes itself to the window. */
  width?: number | null;
  /** Gives the pane's element to whoever measures it. */
  paneRef?: (element: HTMLElement | null) => void;
  /** Puts the pane away. With it, the pane ends in a press that does so, below the last folder. */
  onHide?: () => void;
}

const FolderTreePane: React.FC<FolderTreePaneProps> = ({ currentFolder, setCurrentFolder, width, paneRef, onHide }) => {
  const { currentAccount } = useAccount();
  const { data } = useCachedFolders(currentAccount?.id);
  const { collapsed, toggle } = useCollapsedFolders();
  const details = data?.folder_details;
  const tree = useMemo(() => folderTree(details ?? []), [details]);
  // The open folder is always in view, whatever was collapsed above it.
  const rows = useMemo(() => {
    const delimiter = folderDelimiter((details ?? []).map((folder) => folder.name));
    const closed = new Set(collapsed);
    for (const path of ancestorPaths(currentFolder, delimiter)) closed.delete(path);
    return visibleRows(tree, closed).map((row) => ({ ...row, isOpen: !closed.has(row.node.path) }));
  }, [tree, details, collapsed, currentFolder]);

  return (
    <nav
      ref={paneRef}
      className={'flex h-full shrink-0 flex-col bg-card text-sm ' + (width == null ? 'w-36 lg:w-40 xl:w-48' : '')}
      style={width == null ? undefined : { width }}
      aria-label="Folders"
      data-testid="folder-tree"
    >
      <div className="min-h-0 flex-1 overflow-y-auto py-1.5">
      {rows.map(({ node, depth, isOpen }) => {
        const isCurrent = node.path === currentFolder;
        const unseen = isOpen ? node.unseen : node.unseenWithin;
        const Icon = node.path === INBOX ? Inbox : Folder;
        return (
          <React.Fragment key={node.path}>
          <div
            className={`flex items-center pr-2 ${isCurrent ? 'bg-primary/10 font-medium' : 'hover:bg-muted/50'}`}
            style={{ paddingLeft: `${depth * INDENT_REM + 0.25}rem` }}
          >
            {node.children.length > 0 ? (
              <button
                type="button"
                className="p-0.5 text-muted-foreground hover:text-foreground"
                aria-label={`${isOpen ? 'Close' : 'Open'} ${node.label}`}
                aria-expanded={isOpen}
                onClick={() => toggle(node.path)}
              >
                {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              </button>
            ) : (
              <span className="w-[1.125rem]" />
            )}
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left"
              aria-current={isCurrent ? 'page' : undefined}
              title={node.path}
              onClick={() => (node.isFolder ? setCurrentFolder(node.path) : toggle(node.path))}
            >
              <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{node.label}</span>
              {unseen > 0 && <span className="ml-auto pl-1 text-xs tabular-nums text-muted-foreground">{unseen}</span>}
            </button>
          </div>
          {node.path === INBOX && (
            <SnoozedFolderRow currentFolder={currentFolder} setCurrentFolder={setCurrentFolder} indentRem={(depth + 1) * INDENT_REM + 0.25} />
          )}
          </React.Fragment>
        );
      })}
      </div>
      {onHide && (
        <button
          type="button"
          onClick={onHide}
          title="Hide folders"
          className="flex h-8 shrink-0 items-center gap-1.5 border-t border-border px-2 text-xs text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <ChevronsLeft aria-hidden className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Hide folders</span>
        </button>
      )}
    </nav>
  );
};

export default FolderTreePane;
