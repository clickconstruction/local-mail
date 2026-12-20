// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The looks the Account sync section shares with the connection cards above it.

import type { VaultTone } from './vaultLogic';

export const FIELD = 'mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm';

export const TONE: Record<VaultTone, string> = {
  working: 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400',
  problem: 'border-destructive/50 text-destructive',
  off: 'border-border text-muted-foreground',
};

// How a time is written, as on the connection cards.
export const WHEN = 'd MMM yyyy, HH:mm';
