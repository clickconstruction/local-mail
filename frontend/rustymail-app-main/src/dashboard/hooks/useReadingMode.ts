// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The reading mode, shared by every reader on screen and kept between visits.

import { useSyncExternalStore } from 'react';
import { READING_MODE_KEY, readingModeFrom, type ReadingMode } from '../components/reader/readingMode';

const listeners = new Set<() => void>();

function stored(): ReadingMode {
  try {
    return readingModeFrom(window.localStorage.getItem(READING_MODE_KEY));
  } catch {
    return readingModeFrom(null);
  }
}

let current: ReadingMode | undefined;
const read = () => (current ??= stored());

function subscribe(listener: () => void) {
  // Another window of the app changed it.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== READING_MODE_KEY) return;
    current = stored();
    listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function setReadingMode(mode: ReadingMode) {
  current = mode;
  try {
    window.localStorage.setItem(READING_MODE_KEY, mode);
  } catch {
    // Storage is unavailable: the mode still holds until the app closes.
  }
  listeners.forEach((listener) => listener());
}

export function useReadingMode(): [ReadingMode, (mode: ReadingMode) => void] {
  return [useSyncExternalStore(subscribe, read), setReadingMode];
}
