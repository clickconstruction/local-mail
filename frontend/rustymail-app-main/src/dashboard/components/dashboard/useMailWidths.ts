// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { useLayoutEffect, useRef, useState } from 'react';
import { FOLDER_WIDTH, LIST_MIN, mailPaneWidths } from './dashboardLayout';

function useWidthPreference(key: string) {
  const [width, setWidth] = useState(() => {
    try {
      const value = Number(localStorage.getItem(key));
      if (Number.isFinite(value) && value > 0) return value;
    } catch { /* Use the default when storage is unavailable. */ }
    return undefined;
  });
  const update = (value: number | undefined, commit: boolean) => {
    setWidth(value);
    if (!commit) return;
    try {
      if (value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, String(value));
    } catch { /* Keep the adjustment for this session. */ }
  };
  return { width, update };
}

export function useMailWidths(hasFolders: boolean, listPercent: number, collapsed: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [total, setTotal] = useState(0);
  const tree = useWidthPreference('localMail.folders.width');
  const messages = useWidthPreference('localMail.messages.width');
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      if (element.clientWidth) setTotal(element.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { folders, folderMax, treeWidth, list, listMax } = mailPaneWidths(total, hasFolders, listPercent, tree.width, messages.width, collapsed);
  const controls = (width: number, minimum: number, maximum: number, preference: ReturnType<typeof useWidthPreference>) => ({
    width, minimum, maximum,
    reset: () => preference.update(undefined, true),
    resize: (value: number, commit: boolean) => preference.update(Math.max(minimum, Math.min(maximum, Math.round(value))), commit),
  });
  return {
    ref,
    treeWidth,
    folders: controls(folders, FOLDER_WIDTH.min, folderMax, tree),
    list: controls(list, LIST_MIN, listMax, messages),
  };
}
