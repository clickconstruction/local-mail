// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The Connect screen: the other apps this one talks to.

import { NativeTools } from '../NativeTools';
import React, { useEffect, useRef } from 'react';
import AccountSyncPanel from '../vault/AccountSyncPanel';
import { takeAccountSyncAsk } from '../vault/showAccountSync';
import { useVaultStatus } from '../vault/useVault';
import AppConnectionCard from './AppConnectionCard';
import { useConnections } from './useConnections';

const ConnectScreen: React.FC = () => {
  const { data: connections, isError } = useConnections();
  // Another screen's link to Account sync is answered once everything above the
  // section and the section's own steps are drawn. Either can arrive last, and
  // scrolling before both leaves the section short or pushed back down.
  const vault = useVaultStatus();
  const accountSync = useRef<HTMLDivElement>(null);
  const isDrawn = (Boolean(connections) || isError) && (Boolean(vault.data) || vault.isError);
  useEffect(() => {
    if (isDrawn && takeAccountSyncAsk()) accountSync.current?.scrollIntoView({ block: 'start' });
  }, [isDrawn]);
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 space-y-4 overflow-y-auto" data-testid="connect-screen">
      <div>
        <h1 className="text-lg font-medium">Connect</h1>
        <p className="text-sm text-muted-foreground">Choose which apps can work with your mail.</p>
      </div>
      <NativeTools action="setupClaude" />
      {isError && <p className="text-sm text-destructive">The connections could not be read.</p>}
      {connections?.map((connection) => <AppConnectionCard key={connection.app} connection={connection} />)}
      <div ref={accountSync}>
        <AccountSyncPanel />
      </div>
    </div>
  );
};

export default ConnectScreen;
