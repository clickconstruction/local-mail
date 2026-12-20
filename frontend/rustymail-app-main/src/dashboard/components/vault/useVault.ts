// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// How account sync stands, and the changes that carry no secret. The sign-in
// and the recovery key go through useVaultSecrets instead.

import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useConnections } from '../connections/useConnections';
import {
  deleteRemoteVault,
  exportAccounts,
  forgetAccount,
  importAccounts,
  readVaultStatus,
  switchVault,
  syncVault,
} from './vaultApi';
import type { ReportHandler, SyncInput, SyncReport, VaultStatus } from './vaultTypes';

export const VAULT_QUERY_KEY = 'vault';

/** Shows the standing a change answered with. */
export function useShowVaultStatus() {
  const queryClient = useQueryClient();
  return (status: VaultStatus) => queryClient.setQueryData<VaultStatus>([VAULT_QUERY_KEY], status);
}

/** Reads the standing again after a change that answered with something else. */
export function useRereadVaultStatus() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: [VAULT_QUERY_KEY] });
}

// A token pasted on the Connect section signs this computer in too, so the
// standing is read again whenever a connection is made or removed there.
function useRereadWhenConnectionsChange() {
  const { data: connections } = useConnections();
  const reread = useRereadVaultStatus();
  const connected = connections?.map((connection) => `${connection.app}:${connection.connected}`).join();
  const seen = useRef(connected);
  useEffect(() => {
    if (seen.current !== undefined && seen.current !== connected) void reread();
    seen.current = connected;
  });
}

/** How account sync stands on this computer. */
export function useVaultStatus() {
  useRereadWhenConnectionsChange();
  return useQuery<VaultStatus>({
    queryKey: [VAULT_QUERY_KEY],
    queryFn: readVaultStatus,
    refetchOnMount: 'always',
  });
}

/** How a sync or an import tells what it did: its report, or nothing if it failed. */
export const telling = (onReport: ReportHandler) => ({
  onSuccess: onReport,
  onError: () => onReport(null),
});

/** Turns syncing on its own on or off. The server keeps it that way. */
export function useSwitchVault() {
  return useMutation<VaultStatus, Error, boolean>({
    mutationFn: switchVault,
    onSuccess: useShowVaultStatus(),
  });
}

/** Brings this computer and the others into step now. */
export function useSyncVault() {
  return useMutation<SyncReport, Error, SyncInput>({
    mutationFn: syncVault,
    // A failed sync changes the standing too: it is what the last try said.
    onSettled: useRereadVaultStatus(),
  });
}

/** Saves every account on this computer as one locked file. */
export function useExportAccounts() {
  return useMutation<void, Error, void>({ mutationFn: exportAccounts });
}

/** Takes in the accounts from an exported file. */
export function useImportAccounts() {
  return useMutation<SyncReport, Error, File>({
    mutationFn: async (file) => importAccounts(await file.text()),
    onSettled: useRereadVaultStatus(),
  });
}

/** Removes the account with this address from every computer that syncs. */
export function useForgetAccount() {
  return useMutation<SyncReport, Error, string>({
    mutationFn: forgetAccount,
    onSettled: useRereadVaultStatus(),
  });
}

/** Deletes the vault at Todo Tooling and turns sync off here. */
export function useDeleteVault() {
  return useMutation<VaultStatus, Error, void>({
    mutationFn: deleteRemoteVault,
    onSuccess: useShowVaultStatus(),
  });
}
