// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The switch that keeps accounts in sync on their own, the button that syncs
// now, and when and how the last sync went.

import React from 'react';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { telling, useSwitchVault, useSyncVault } from './useVault';
import { isAlreadyShown } from './vaultLogic';
import { WHEN } from './vaultStyles';
import type { ReportHandler, VaultStatus } from './vaultTypes';

const SWITCH_LABEL = 'Keep accounts in sync on this computer';

const LastSync: React.FC<{ status: VaultStatus }> = ({ status }) => (
  <div data-testid="vault-last-sync">
    <p className="text-muted-foreground">
      {status.synced_at ? `Last synced ${format(new Date(status.synced_at), WHEN)}` : 'Not synced yet'}
    </p>
    {status.last_error && <p className="text-destructive">The last sync did not work: {status.last_error}</p>}
  </div>
);

const SyncControls: React.FC<{ status: VaultStatus; onReport: ReportHandler }> = ({
  status,
  onReport,
}) => {
  const switchVault = useSwitchVault();
  const sync = useSyncVault();
  const syncProblem = sync.error && !isAlreadyShown(sync.error, status) ? sync.error : null;
  const problem = switchVault.error ?? syncProblem;
  return (
    <div className="space-y-3" data-testid="vault-sync-controls">
      <label className="flex items-center gap-2">
        <Switch
          checked={status.is_on}
          disabled={switchVault.isPending}
          onCheckedChange={(enabled) => switchVault.mutate(enabled)}
          aria-label={SWITCH_LABEL}
          data-testid="vault-switch"
        />
        <span>{SWITCH_LABEL}</span>
      </label>
      {!status.is_on && <p className="text-muted-foreground">Off. Accounts sync only when you choose Sync now.</p>}
      <LastSync status={status} />
      {problem && <p className="text-destructive" role="alert">{problem.message}</p>}
      <Button size="sm" variant="outline" disabled={sync.isPending} onClick={() => sync.mutate({}, telling(onReport))}>
        {sync.isPending ? 'Syncing…' : 'Sync now'}
      </Button>
    </div>
  );
};

export default SyncControls;
