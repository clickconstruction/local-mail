// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { useState } from 'react';
import { PROCESS_WIDTH, processWidth } from './processLogic';

const STORAGE_KEY = 'localMail.process.width';

export function useProcessWidth(editing: boolean) {
  const [preferred, setPreferred] = useState(() => {
    try {
      return processWidth(Number(localStorage.getItem(STORAGE_KEY) ?? NaN));
    } catch {
      return PROCESS_WIDTH.initial;
    }
  });
  const width = processWidth(preferred, editing);
  const resize = (value: number, commit: boolean) => {
    const next = processWidth(value, editing);
    setPreferred(next);
    if (commit) {
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch { /* Resizing still works when storage is unavailable. */ }
    }
  };
  return { width, minimum: editing ? PROCESS_WIDTH.editor : PROCESS_WIDTH.min, resize };
}
