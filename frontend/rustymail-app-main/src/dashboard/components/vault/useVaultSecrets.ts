// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The requests that carry a secret: the Todo Tooling password and the recovery
// key. A mutation would remember what it was given and what came back, so
// these keep only whether a request is under way and what went wrong.

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CONNECTIONS_QUERY_KEY } from '../connections/useConnections';
import { FOLLOW_UPS_QUERY_KEY } from '../process/useProcessQueue';
import { useRereadVaultStatus, useShowVaultStatus } from './useVault';
import { enterRecoveryKey, showRecoveryKey, signInToTodoTooling } from './vaultApi';
import type { SignInInput } from './vaultTypes';

// One request with a secret in it. `run` answers undefined when it failed.
function useSecretRequest<Secret, Answer>(send: (secret: Secret) => Promise<Answer>) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const run = async (secret: Secret): Promise<Answer | undefined> => {
    setIsPending(true);
    setError(null);
    try {
      return await send(secret);
    } catch (problem) {
      setError(problem instanceof Error ? problem : new Error(String(problem)));
      return undefined;
    } finally {
      setIsPending(false);
    }
  };
  return { run, isPending, error };
}

/** Signs in to Todo Tooling once. Signing in also connects the app above. */
export function useVaultSignIn() {
  const queryClient = useQueryClient();
  const showStatus = useShowVaultStatus();
  const { run, isPending, error } = useSecretRequest(signInToTodoTooling);
  const signIn = async (input: SignInInput) => {
    const status = await run(input);
    if (!status) return;
    showStatus(status);
    await Promise.all(
      [CONNECTIONS_QUERY_KEY, FOLLOW_UPS_QUERY_KEY].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))
    );
  };
  return { signIn, isPending, error };
}

/** Takes the recovery key from another computer. Answers whether it was kept. */
export function useEnterRecoveryKey() {
  const showStatus = useShowVaultStatus();
  const { run, isPending, error } = useSecretRequest(enterRecoveryKey);
  const enter = async (recoveryKey: string): Promise<boolean> => {
    const status = await run(recoveryKey);
    if (status) showStatus(status);
    return status !== undefined;
  };
  return { enter, isPending, error };
}

/** The recovery key while it is on screen. It is made if this computer has none. */
export function useShownRecoveryKey() {
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const rereadStatus = useRereadVaultStatus();
  const { run, isPending, error } = useSecretRequest<void, string>(showRecoveryKey);
  const show = async () => {
    const shown = await run();
    if (shown === undefined) return;
    setRecoveryKey(shown);
    // Making the first key changes how account sync stands.
    await rereadStatus();
  };
  const hide = () => setRecoveryKey(null);
  return { recoveryKey, show, hide, isPending, error };
}
