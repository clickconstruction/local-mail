// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The folder pane's width and open state, remembered on this computer.

import { useCallback, useEffect, useState } from 'react';
import { FOLDER_PANE_KEY, folderPaneFrom, type FolderPane } from './folderPane';

function stored(): FolderPane {
  try {
    return folderPaneFrom(localStorage.getItem(FOLDER_PANE_KEY));
  } catch {
    return folderPaneFrom(null);
  }
}

export function useFolderPane() {
  const [pane, setPane] = useState<FolderPane>(stored);
  useEffect(() => {
    try {
      localStorage.setItem(FOLDER_PANE_KEY, JSON.stringify(pane));
    } catch {
      // Storage is unavailable: the pane still holds until the app closes.
    }
  }, [pane]);
  const change = useCallback((next: (current: FolderPane) => FolderPane) => setPane(next), []);
  return { pane, change };
}
