// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Another screen asking for the Account sync section, such as the empty
// Accounts screen's link to it. The asker opens the Connect screen, which
// scrolls to the section once the whole screen is drawn: the section sits below
// the app connections, and both arrive after the screen opens.

let isAskedFor = false;

/** Asks the Connect screen to scroll to Account sync the next time it is drawn. */
export function askForAccountSync(): void {
  isAskedFor = true;
}

/** Whether the section was asked for since the last call. Each ask is answered once. */
export function takeAccountSyncAsk(): boolean {
  const wasAskedFor = isAskedFor;
  isAskedFor = false;
  return wasAskedFor;
}
