// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An account's sender preferences, kept by the server, and the one way to change
// them. The menu shows a change at once; the lists follow when the server has it.

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL } from '../../../config/api';
import { useToast } from '../../../hooks/use-toast';
import { authFetch } from '../../api/authFetch';
import { importOldRules } from './importOldRules';
import { EMPTY_STORE, hasChanges, readStore, storeChanges, type SenderPrefStore } from './senderPrefs';

const SENDER_PREFS_QUERY_KEY = 'sender-prefs';
// The mail lists are kept under this key, then the account (useEmailListQueries.ts).
const EMAIL_LISTS_QUERY_KEY = 'emails';
const PREFERENCES_URL = API_BASE_URL + '/dashboard/senders/preferences';

async function fetchStore(accountId: string): Promise<SenderPrefStore> {
  const afterImport = await importOldRules(accountId);
  if (afterImport) return afterImport;
  const response = await authFetch(`${PREFERENCES_URL}?account_id=${encodeURIComponent(accountId)}`);
  if (!response.ok) throw new Error('Sender settings are unavailable');
  return readStore(await response.json());
}

export interface SenderPrefsAccess {
  store: SenderPrefStore;
  /** The new preferences, and a sentence saying what changed. */
  change: (next: SenderPrefStore, said: string) => void;
}

export function useSenderPrefs(accountId: string | undefined): SenderPrefsAccess {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const queryKey = [SENDER_PREFS_QUERY_KEY, accountId];
  const { data } = useQuery({ queryKey, queryFn: () => fetchStore(accountId!), enabled: !!accountId });
  const store = data ?? EMPTY_STORE;

  const save = async (next: SenderPrefStore, said: string) => {
    const changes = storeChanges(store, next);
    if (!accountId || !hasChanges(changes)) return;
    queryClient.setQueryData(queryKey, next);
    try {
      const response = await authFetch(PREFERENCES_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_id: accountId, ...changes }),
      });
      if (!response.ok) throw new Error('Sender settings could not be saved');
      queryClient.setQueryData(queryKey, readStore(await response.json()));
      toast({ title: said, description: 'Only how the Inbox is shown changed. No mail moved.' });
    } catch {
      toast({ title: 'Not saved', description: 'The sender setting could not be kept, so nothing changed.', variant: 'destructive' });
      await queryClient.invalidateQueries({ queryKey });
    }
    await queryClient.invalidateQueries({ queryKey: [EMAIL_LISTS_QUERY_KEY, accountId] });
  };

  return { store, change: (next, said) => void save(next, said) };
}
