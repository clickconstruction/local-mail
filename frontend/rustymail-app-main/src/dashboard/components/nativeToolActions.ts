// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import type { SharingRequest } from './accountSharing';
import { useQuery } from '@tanstack/react-query';
import { toast } from '@/hooks/use-toast';

type Action = 'reviewMoves' | 'setupClaude' | 'setupModels';
type Bridge = { postMessage: (request: SharingRequest | { op: Action | 'suggestedMoveCount' | 'askConfigured' } | { op: 'askLocal'; prompt: string } | { op: 'ask'; mode: 'local' | 'online'; prompt: string }) => Promise<unknown> };
export const mailActions = () =>
  (window as Window & { webkit?: { messageHandlers?: { mailActions?: Bridge } } }).webkit?.messageHandlers?.mailActions;

// The native footer already reads the cache. Share its last count across both controls.
export function useSuggestedMoves() {
  const native = mailActions();
  const { data } = useQuery({
    queryKey: ['native-suggested-moves'],
    enabled: !!native,
    retry: false,
    staleTime: 5000,
    refetchInterval: 15000,
    queryFn: async () => {
      const count = await native?.postMessage({ op: 'suggestedMoveCount' });
      return typeof count === 'number' && count > 0 ? count : 0;
    },
  });
  return native ? data ?? 0 : 0;
}

// This only opens a native window. Settings changes and connections stay user initiated.
export async function openNativeTool(action: Action) {
  try {
    const native = mailActions();
    if (!native) throw new Error('Native app required');
    await native.postMessage({ op: action });
  } catch {
    toast({ title: 'Couldn’t open this window', description: 'Try again from Local Mail.', variant: 'destructive' });
  }
}
