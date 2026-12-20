// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Account sync on the Connect screen: the steps that keep this computer's mail
// accounts the same as the owner's other computers, each shown when it is the
// one needed. Only syncing needs the Todo Tooling sign-in; the recovery key,
// exporting and importing work without it.

import React, { useEffect, useRef, useState } from 'react';
import { useAccount } from '@/contexts/AccountContext';
import MoreVaultActions from './MoreVaultActions';
import RecoveryKeyBox from './RecoveryKeyBox';
import RecoveryKeySetup from './RecoveryKeySetup';
import SyncControls from './SyncControls';
import SyncReportLines from './SyncReportLines';
import VaultSignInForm from './VaultSignInForm';
import { useVaultStatus } from './useVault';
import { useShownRecoveryKey } from './useVaultSecrets';
import { changedAccounts, vaultStanding } from './vaultLogic';
import { takeAccountSyncAsk } from './showAccountSync';
import { TONE } from './vaultStyles';
import type { SyncReport, VaultStatus } from './vaultTypes';

const RESTART_NOTICE = 'A sign-in registration arrived. Quit and reopen Local Mail to finish.';

const Steps: React.FC<{ status: VaultStatus }> = ({ status }) => {
  const { refreshAccounts } = useAccount();
  const shownKey = useShownRecoveryKey();
  const [report, setReport] = useState<SyncReport | null>(null);
  const showReport = (done: SyncReport | null) => {
    setReport(done);
    if (done && changedAccounts(done)) void refreshAccounts();
  };
  return (
    <div className="mt-4 space-y-4 text-sm">
      {!status.is_signed_in && <VaultSignInForm />}
      {!status.has_key && !shownKey.recoveryKey && (
        <RecoveryKeySetup onMake={shownKey.show} isMaking={shownKey.isPending} />
      )}
      {shownKey.error && <p className="text-destructive" role="alert">{shownKey.error.message}</p>}
      {shownKey.recoveryKey && <RecoveryKeyBox recoveryKey={shownKey.recoveryKey} onClose={shownKey.hide} />}
      {status.has_key && status.is_signed_in && <SyncControls status={status} onReport={showReport} />}
      {report && <SyncReportLines report={report} />}
      {(status.restart_needed || report?.restart_needed) && (
        <p role="status" data-testid="vault-restart-needed">{RESTART_NOTICE}</p>
      )}
      {status.has_key && (
        <MoreVaultActions isSignedIn={status.is_signed_in} onShowKey={shownKey.show} onReport={showReport} />
      )}
    </div>
  );
};

const AccountSyncPanel: React.FC = () => {
  const { data: status, isError } = useVaultStatus();
  const standing = status ? vaultStanding(status) : null;
  // Another screen's link here is answered once the steps are drawn, so the
  // section is scrolled to at its full height.
  const section = useRef<HTMLElement>(null);
  const isDrawn = Boolean(status) || isError;
  useEffect(() => {
    if (isDrawn && takeAccountSyncAsk()) section.current?.scrollIntoView({ block: 'start' });
  }, [isDrawn]);
  return (
    <section ref={section} className="rounded-lg border border-border bg-card p-5" data-testid="account-sync">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">Account sync</h2>
        {standing && (
          <span className={`rounded-full border px-2 py-0.5 text-xs ${TONE[standing.tone]}`} data-testid="vault-standing">
            {standing.label}
          </span>
        )}
      </div>
      <p className="mt-1 break-words text-sm text-muted-foreground">
        Keeps your mail accounts the same on each of your computers, through Todo Tooling. They are locked with your
        recovery key before they leave this computer.
      </p>
      {isError && <p className="mt-3 text-sm text-destructive">Account sync could not be read.</p>}
      {status && <Steps status={status} />}
    </section>
  );
};

export default AccountSyncPanel;
