// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The requests behind account sync, one for each /vault route. Nothing here
// keeps or logs what it sends or gets back.

import { API_BASE_URL } from '../../../config/api';
import { authFetch, downloadWithAuth } from '../../api/authFetch';
import type { SignInInput, SyncInput, SyncReport, VaultStatus } from './vaultTypes';

const VAULT_URL = `${API_BASE_URL}/dashboard/vault`;
const JSON_HEADERS = { 'Content-Type': 'application/json' };
// The name the file gets if the server does not give one.
const EXPORT_FILE_NAME = 'local-mail-accounts.lmvault';

// One request about account sync; the server's own words when it says no.
async function ask<Answer>(path: string, init: RequestInit, fallback: string): Promise<Answer> {
  const response = await authFetch(`${VAULT_URL}${path}`, init);
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new Error(problem?.error ?? fallback);
  }
  return response.json();
}

const sending = (method: string, body: object): RequestInit => ({
  method,
  headers: JSON_HEADERS,
  body: JSON.stringify(body),
});

export const readVaultStatus = () => ask<VaultStatus>('', {}, 'Account sync could not be read');

export const signInToTodoTooling = (input: SignInInput) =>
  ask<VaultStatus>('/sign-in', sending('POST', input), 'The sign-in could not be tried');

/** Hands this computer's token back to Todo Tooling and forgets it here. */
export const signOutOfTodoTooling = () =>
  ask<VaultStatus>('/sign-in', { method: 'DELETE' }, 'This computer could not be signed out');

/** This computer's recovery key; a new one is made if it has none. */
export const showRecoveryKey = async (): Promise<string> => {
  const answer = await ask<{ recovery_key: string }>('/key', { method: 'POST' }, 'The recovery key could not be shown');
  return answer.recovery_key;
};

export const enterRecoveryKey = (recoveryKey: string) =>
  ask<VaultStatus>('/key', sending('PUT', { recovery_key: recoveryKey }), 'The recovery key could not be kept');

export const switchVault = (enabled: boolean) =>
  ask<VaultStatus>('/enabled', sending('PUT', { enabled }), 'Account sync could not be switched');

export const syncVault = (input: SyncInput) =>
  ask<SyncReport>('/sync', sending('POST', input), 'The accounts could not be synced');

/** Saves every account on this computer as one locked file. */
export const exportAccounts = () => downloadWithAuth(`${VAULT_URL}/export`, EXPORT_FILE_NAME);

export const importAccounts = (fileText: string) =>
  ask<SyncReport>('/import', sending('POST', { bundle: fileText }), 'The file could not be imported');

export const forgetAccount = (emailAddress: string) =>
  ask<SyncReport>('/forget', sending('POST', { email_address: emailAddress }), 'The account could not be removed');

export const deleteRemoteVault = () =>
  ask<VaultStatus>('/remote', { method: 'DELETE' }, 'The vault could not be deleted');
