// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// What the Account sync section says and asks for, apart from drawing it.

import type { SyncReport, VaultStatus } from './vaultTypes';

export type VaultTone = 'working' | 'problem' | 'off';

export interface VaultStanding {
  label: string;
  tone: VaultTone;
}

export function vaultStanding(status: VaultStatus): VaultStanding {
  if (!status.has_key) return { label: 'Not set up', tone: 'off' };
  if (!status.is_signed_in) return { label: 'Not signed in', tone: 'off' };
  if (!status.is_on) return { label: 'Off', tone: 'off' };
  if (status.last_error) return { label: 'On, but not working', tone: 'problem' };
  return { label: 'On', tone: 'working' };
}

// Whether a failed sync said only what the standing already says. The server
// notes a failed sync as the last error, so it is shown once.
export function isAlreadyShown(problem: Error, status: VaultStatus): boolean {
  return Boolean(status.last_error) && problem.message.endsWith(status.last_error);
}

export const NOTHING_TO_CHANGE = 'Nothing to change';
const SENT_TO_TODO_TOOLING = 'Sent this computer’s changes to Todo Tooling';

const named = (did: string, addresses: string[]): string[] =>
  addresses.length ? [`${did} ${addresses.join(', ')}`] : [];

// A sync or an import in words, one line for each thing it did.
export function reportInWords(report: SyncReport): string[] {
  const lines = [
    ...named('Added', report.added),
    ...named('Updated', report.updated),
    ...named('Removed', report.removed),
    ...(report.uploaded ? [SENT_TO_TODO_TOOLING] : []),
    ...report.problems,
  ];
  return lines.length ? lines : [NOTHING_TO_CHANGE];
}

// Whether the accounts on this computer are different after it.
export function changedAccounts(report: SyncReport): boolean {
  return report.added.length + report.updated.length + report.removed.length > 0;
}

// Why the sign-in cannot be tried yet; null when it can.
export function signInProblem(email: string, password: string): string | null {
  if (!email.trim()) return 'Enter the email you use at Todo Tooling.';
  if (!password) return 'Enter the password.';
  return null;
}

const RECOVERY_KEY_LENGTH = 64;
const KEY_FILLER = /[-\s]/g;

// The recovery key as typed, without the dashes and spaces it is shown with.
const keyCharacters = (typed: string) => typed.replace(KEY_FILLER, '');

// Why the recovery key cannot be tried yet; null when it can. The server
// checks the same and has the last word.
export function recoveryKeyProblem(typed: string): string | null {
  if (!typed.trim()) return 'Enter the recovery key.';
  if (keyCharacters(typed).length !== RECOVERY_KEY_LENGTH) {
    return `A recovery key has ${RECOVERY_KEY_LENGTH} letters and digits.`;
  }
  return null;
}

// Why an account cannot be removed everywhere yet; null when it can.
export function forgetProblem(address: string): string | null {
  const [name, domain, ...rest] = address.trim().split('@');
  return name && domain && rest.length === 0 ? null : 'Enter the account’s full address.';
}
