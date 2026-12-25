// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An earlier version kept the owner's category for a sender in the browser, each
// sender named by a hash. The server can match a hash to a sender, so it takes the
// choices over; the browser then forgets the ones it took.

import { API_BASE_URL } from '../../../config/api';
import { authFetch } from '../../api/authFetch';
import { readRules, rulesKey, rulesLeft } from '../emailList/inbox';
import { readStore, type SenderPrefStore } from './senderPrefs';

// Accounts already tried since the page loaded. Choices left over belong to another
// account, or to a sender with no mail here, and are not worth asking about again.
const tried = new Set<string>();

/** Hands the saved choices to the server. Answers the account's preferences when it did. */
export async function importOldRules(accountId: string): Promise<SenderPrefStore | undefined> {
  const rules = readRules(localStorage.getItem(rulesKey));
  if (tried.has(accountId) || Object.keys(rules).length === 0) return undefined;
  tried.add(accountId);
  const response = await authFetch(API_BASE_URL + '/dashboard/senders/preferences/import', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account_id: accountId, rules }),
  });
  if (!response.ok) return undefined;
  const answer = await response.json() as { imported?: string[]; store?: unknown };
  const left = rulesLeft(rules, answer.imported ?? []);
  if (Object.keys(left).length) localStorage.setItem(rulesKey, JSON.stringify(left));
  else localStorage.removeItem(rulesKey);
  return readStore(answer.store);
}
