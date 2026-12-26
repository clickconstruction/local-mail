// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The "Move to folder" popup's position, and closing it on an outside click or Escape.

import { useState, useEffect } from 'react';
import type { Email } from './types';

export function useFolderMovePopup() {
  const [folderMovePopup, setFolderMovePopup] = useState<{email: Email, x: number, y: number} | null>(null);

  // Close folder popup when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (folderMovePopup) {
        setFolderMovePopup(null);
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [folderMovePopup]);

  // Close folder popup on ESC
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && folderMovePopup) {
        setFolderMovePopup(null);
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [folderMovePopup]);

  return {
    folderMovePopup,
    setFolderMovePopup,
  };
}
