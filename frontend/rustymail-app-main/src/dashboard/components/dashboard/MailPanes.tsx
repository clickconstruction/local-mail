// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Mail's optional folder tree, message list and reader share one row.

import React, { useLayoutEffect, useState } from 'react';
import { parseFolderLayout, type FolderLayout } from './dashboardLayout';
import { OutboxProvider } from '../scheduling/OutboxProvider';
import EmailBody from '../EmailBody';
import EmailList, { EmailContext } from '../EmailList';
import PaneDivider from './PaneDivider';
import { useMailWidths } from './useMailWidths';
import type { PendingDeepLink } from './useDeepLinkParams';

const FOLDER_LAYOUT_KEY = 'localMail.folderLayout';

interface MailPanesProps {
  syncSlot: HTMLDivElement | null;
  onCloseAsk?: () => void;
  // Share of the tab's height, in percent.
  heightPercent: number;
  // The mail list's share of the width, in percent.
  listWidthPercent: number;
  currentFolder: string;
  setCurrentFolder: (folder: string) => void;
  selectedEmailContext: EmailContext | undefined;
  onEmailSelect: (context: EmailContext | undefined) => void;
  pendingDeepLink: PendingDeepLink | null;
  onPendingDeepLinkConsumed: () => void;
  // The folder tree, in the layouts that show one to the left of the list.
  folderTree?: React.ReactNode;
}

const MailPanes: React.FC<MailPanesProps> = ({
  syncSlot,
  onCloseAsk,
  heightPercent,
  listWidthPercent,
  currentFolder,
  setCurrentFolder,
  selectedEmailContext,
  onEmailSelect,
  pendingDeepLink,
  onPendingDeepLinkConsumed,
  folderTree,
}) => {
  const [layout, setLayout] = useState<FolderLayout>(() => {
    try { return parseFolderLayout(localStorage.getItem(FOLDER_LAYOUT_KEY)); }
    catch { return 'sidebar'; }
  });
  const collapsed = !!folderTree && layout === 'header';
  const { ref, folders, list, treeWidth } = useMailWidths(!!folderTree, listWidthPercent, collapsed);
  const [sliding, setSliding] = useState(false);
  const choose = (next: FolderLayout) => {
    if (collapsed !== (next === 'header')) setSliding(true);
    setLayout(next);
    try { localStorage.setItem(FOLDER_LAYOUT_KEY, next); }
    catch { /* Keep the choice until this window closes. */ }
  };
  // Only animate layout changes. Dragging the dividers must track the pointer.
  useLayoutEffect(() => {
    if (!sliding) return;
    const timer = window.setTimeout(() => setSliding(false), 180);
    return () => window.clearTimeout(timer);
  }, [sliding, collapsed]);
  const motion = sliding ? 'motion-safe:transition-[width] motion-safe:duration-150 motion-safe:ease-out' : '';
  return (
    <OutboxProvider>
    <div ref={ref} className="flex min-h-0 min-w-0 overflow-hidden" style={{ height: `${heightPercent}%` }}>
      {folderTree && (
        <>
          <div id="mail-folders" inert={collapsed} aria-hidden={collapsed}
            className={`min-h-0 shrink-0 overflow-clip ${motion}`} style={{ width: folders.width }}>
            <div className="h-full" style={{ width: treeWidth }}>{folderTree}</div>
          </div>
          {!collapsed && <PaneDivider label="Resize folders" {...folders} />}
        </>
      )}
      <div className={`min-h-0 shrink-0 overflow-hidden ${motion}`} style={{ width: list.width }}>
        <EmailList
          syncSlot={syncSlot}
          folderControl={folderTree ? { layout, choose } : undefined}
          currentFolder={currentFolder}
          setCurrentFolder={setCurrentFolder}
          onEmailSelect={onEmailSelect}
          selectedUid={selectedEmailContext?.uid}
          pendingSelectUid={pendingDeepLink?.uid ?? null}
          pendingSelectFolder={pendingDeepLink?.folder}
          pendingSelectAccountId={pendingDeepLink?.accountId}
          onPendingSelectConsumed={onPendingDeepLinkConsumed}
        />
      </div>
      <PaneDivider label="Resize message list" {...list} />
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
        <EmailBody onCloseAsk={onCloseAsk} currentFolder={currentFolder} selectedEmailContext={selectedEmailContext} />
      </div>
    </div>
    </OutboxProvider>
  );
};

export default MailPanes;
