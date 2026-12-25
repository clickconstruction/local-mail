// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The snooze routes: what is snoozed for an account, and the five things that can
// be done to a snooze. Every change refreshes the lists it can alter.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL } from '../../../config/api';
import { authFetch } from '../../api/authFetch';
import { CACHED_FOLDERS_QUERY_KEY } from '../emailList/useCachedFolders';
import type { Email } from '../emailList/types';
import { SNOOZE_ON } from './snoozeFeature';
import type { Snooze } from './snoozeState';

export const SNOOZES_QUERY_KEY = 'snoozes';
const EMAILS_QUERY_KEY = 'emails';
// The server has no event for "a mail came back" yet, so the list is asked again
// this often. A finished feature would be told by the server instead.
const SNOOZE_CHECK_MS = 3000;
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export interface SnoozedResponse {
  /** Every snooze of the account, asleep or already back. */
  snoozes: Snooze[];
  /** The mail that is asleep, soonest back first. */
  emails: Email[];
  folder: string;
  count: number;
}

export interface SnoozeRequest {
  account_id: string;
  folder: string;
  uid: number;
  /** RFC 3339, in UTC. */
  wake_at: string;
  alert: boolean;
}

async function ask<T>(path: string, method: string, body: unknown, fallback: string): Promise<T> {
  const response = await authFetch(`${API_BASE_URL}/dashboard/snoozes${path}`, {
    method,
    headers: JSON_HEADERS,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new Error(problem?.error ?? fallback);
  }
  return response.json();
}

export async function fetchSnoozed(accountId: string): Promise<SnoozedResponse> {
  return ask(`?account_id=${encodeURIComponent(accountId)}`, 'GET', undefined, 'The snoozed mail could not be read');
}

/** What is snoozed for the account. Off, and asking nothing, in a build without snooze. */
export function useSnoozes(accountId: string | undefined) {
  return useQuery<SnoozedResponse>({
    queryKey: [SNOOZES_QUERY_KEY, accountId],
    queryFn: () => fetchSnoozed(accountId ?? ''),
    enabled: SNOOZE_ON && !!accountId,
    refetchInterval: SNOOZE_CHECK_MS,
  });
}

export function useRefreshSnoozes() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      [SNOOZES_QUERY_KEY, EMAILS_QUERY_KEY, CACHED_FOLDERS_QUERY_KEY].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })
      )
    );
}

/** Snooze a mail, change its time, take the snooze back, bring it back now, or note it was opened. */
export function useSnoozeChanges() {
  const refresh = useRefreshSnoozes();
  const snooze = useMutation<{ snooze: Snooze }, Error, SnoozeRequest>({
    mutationFn: (request) => ask('', 'POST', request, 'The mail could not be snoozed'),
    onSettled: refresh,
  });
  const change = useMutation<{ snooze: Snooze }, Error, { id: number; wake_at?: string; alert?: boolean }>({
    mutationFn: ({ id, ...changes }) => ask(`/${id}`, 'PATCH', changes, 'The snooze could not be changed'),
    onSettled: refresh,
  });
  const cancel = useMutation<unknown, Error, number>({
    mutationFn: (id) => ask(`/${id}`, 'DELETE', undefined, 'The snooze could not be taken back'),
    onSettled: refresh,
  });
  const wake = useMutation<{ snooze: Snooze }, Error, number>({
    mutationFn: (id) => ask(`/${id}/wake`, 'POST', {}, 'The mail could not be brought back'),
    onSettled: refresh,
  });
  const seen = useMutation<unknown, Error, number>({
    mutationFn: (id) => ask(`/${id}/seen`, 'POST', {}, 'The snooze could not be updated'),
    onSettled: refresh,
  });
  return { snooze, change, cancel, wake, seen };
}
