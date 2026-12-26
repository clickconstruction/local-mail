// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The "Move to folder" popup opened from an email row.

import React from 'react';
import type { Email, CachedFoldersResponse } from './types';

interface FolderMovePopupProps {
  folderMovePopup: { email: Email; x: number; y: number };
  foldersData: CachedFoldersResponse;
  currentFolder: string;
  handleMoveToFolder: (email: Email, targetFolder: string) => void;
}

export const FolderMovePopup: React.FC<FolderMovePopupProps> = ({
  folderMovePopup,
  foldersData,
  currentFolder,
  handleMoveToFolder,
}) => {
  return (
    <div
      className="absolute z-50 bg-popover text-popover-foreground border rounded-lg shadow-lg py-2"
      style={{
        left: `${folderMovePopup.x}px`,
        top: `${folderMovePopup.y}px`,
        minWidth: '200px'
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-3 py-2 text-sm font-semibold border-b">
        Move to folder:
      </div>
      <div className="max-h-64 overflow-y-auto">
        {foldersData.folders
          .filter(folder => folder !== currentFolder)
          .map((folder, index) => (
            // The first folder takes the keyboard, so a list opened with a key can be answered with one.
            // One folder to a line: the list is as wide as its longest name, not as all of them in a row.
            <button
              key={folder}
              autoFocus={index === 0}
              onClick={() => handleMoveToFolder(folderMovePopup.email, folder)}
              className="block w-full px-3 py-2 text-sm text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none transition-colors"
            >
              {folder}
            </button>
          ))}
      </div>
    </div>
  );
};
