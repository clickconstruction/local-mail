// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// How account sync stands on this computer, as GET /vault answers it. The
// recovery key, passwords and tokens are never part of it.
export interface VaultStatus {
  // Whether this computer has the recovery key.
  has_key: boolean;
  // Whether accounts are kept in sync on their own.
  is_on: boolean;
  // Whether this computer has a Todo Tooling token to sync with.
  is_signed_in: boolean;
  revision: number;
  synced_at: string | null;
  // What the last sync said, if it failed.
  last_error: string | null;
  // A sign-in registration arrived and is used once Local Mail is reopened.
  restart_needed: boolean;
}

// What a sync or an import did. The lists hold account addresses.
export interface SyncReport {
  added: string[];
  updated: string[];
  removed: string[];
  // What could not be done this time, in words.
  problems: string[];
  // Whether this computer wrote to Todo Tooling.
  uploaded: boolean;
  revision: number;
  restart_needed: boolean;
}

// Takes what the newest sync or import did, or null when it failed and there
// is nothing to tell.
export type ReportHandler = (report: SyncReport | null) => void;

// The Todo Tooling sign-in. It is sent once and kept nowhere.
export interface SignInInput {
  email: string;
  password: string;
}

export interface SyncInput {
  // Send this computer's sign-ins even if the copies at Todo Tooling are fresh.
  send_sign_ins?: boolean;
}
