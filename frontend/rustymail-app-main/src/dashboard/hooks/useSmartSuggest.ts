// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Whether smart suggest is on, shared by every reader on screen and kept between visits.

import { useSyncExternalStore } from 'react';
import { SMART_SUGGEST_KEY, smartSuggestFrom } from '../components/reader/smartSuggest';

const listeners = new Set<() => void>();

function stored(): boolean {
  try {
    return smartSuggestFrom(window.localStorage.getItem(SMART_SUGGEST_KEY));
  } catch {
    return smartSuggestFrom(null);
  }
}

let current: boolean | undefined;
const read = () => (current ??= stored());

function subscribe(listener: () => void) {
  // Another window of the app changed it.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== SMART_SUGGEST_KEY) return;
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

export function setSmartSuggest(on: boolean) {
  current = on;
  try {
    window.localStorage.setItem(SMART_SUGGEST_KEY, on ? 'on' : 'off');
  } catch {
    // Storage is unavailable: the choice still holds until the app closes.
  }
  listeners.forEach((listener) => listener());
}

export function useSmartSuggest(): [boolean, (on: boolean) => void] {
  return [useSyncExternalStore(subscribe, read), setSmartSuggest];
}
