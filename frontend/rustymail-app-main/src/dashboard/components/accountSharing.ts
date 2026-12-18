// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { mailActions } from './nativeToolActions';
import { useAccount } from '@/contexts/AccountContext';

export interface Listing { id: string; email: string; provider: 'google' | 'microsoft' | 'imap' }
export interface Offer { peer: { name: string; uid: number }; entry: Listing }
export interface SharingState {
  peers: string[];
  shared: Listing[];
  incoming: Offer[];
  linked: Offer[];
  paused: Offer[];
  generation: number;
  problem?: string;
}

export type SharingRequest = { op: 'accountSharing' } & (
  { action: 'list' | 'settings' | 'removed' } |
  { action: 'share'; email: string; peers: string[] } |
  { action: 'withdraw'; id: string } |
  { action: 'connect' | 'begin' | 'resume'; email: string; id: string; peer: string }
);

export const sharingKey = ['mac-account-sharing'] as const;

export async function sharing(request: SharingRequest) {
  const result = await mailActions()?.postMessage(request);
  if (result !== true) throw new Error('Check Local Mail → Settings → Sharing.');
}

export function offerRequest(action: 'connect' | 'begin' | 'resume', offer: Offer): SharingRequest {
  return { op: 'accountSharing', action, email: offer.entry.email, id: offer.entry.id, peer: offer.peer.name };
}

export function useSharing() {
  const { refreshAccounts } = useAccount();
  const last = useRef<number | null>(null);
  const query = useQuery({
    queryKey: sharingKey, enabled: !!mailActions(), retry: false, refetchInterval: 4000,
    queryFn: async () => {
      const result = await mailActions()?.postMessage({ op: 'accountSharing', action: 'list' }) as SharingState;
      if (!Array.isArray(result?.peers)) throw new Error('Sharing unavailable');
      return result;
    },
  });
  const generation = query.data?.generation;
  useEffect(() => {
    if (generation === undefined || last.current === generation) return;
    const previous = last.current;
    last.current = generation;
    if (previous !== null || generation > 0) void refreshAccounts();
  }, [generation, refreshAccounts]);
  return query;
}
