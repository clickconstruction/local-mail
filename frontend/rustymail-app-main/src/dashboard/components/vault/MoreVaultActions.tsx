// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The things done to account sync once in a while, kept out of the way.
// Exporting, importing and showing the key need only the recovery key; the
// rest reach Todo Tooling, so they wait for the sign-in.

import React from 'react';
import { Button } from '@/components/ui/button';
import DeleteVaultButton from './DeleteVaultButton';
import ForgetAccountForm from './ForgetAccountForm';
import ImportAccountsButton from './ImportAccountsButton';
import SignOutButton from './SignOutButton';
import { telling, useExportAccounts, useSyncVault } from './useVault';
import type { ReportHandler } from './vaultTypes';

interface MoreVaultActionsProps {
  isSignedIn: boolean;
  onShowKey: () => void;
  onReport: ReportHandler;
}

const MoreVaultActions: React.FC<MoreVaultActionsProps> = ({ isSignedIn, onShowKey, onReport }) => {
  const sendSignIns = useSyncVault();
  const exportAccounts = useExportAccounts();
  const problem = sendSignIns.error ?? exportAccounts.error;
  return (
    <details className="border-t border-border pt-2" data-testid="vault-more">
      <summary className="cursor-pointer py-1 text-muted-foreground hover:text-foreground">More</summary>
      <div className="mt-2 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={onShowKey}>
            Show recovery key
          </Button>
          <Button size="sm" variant="outline" disabled={exportAccounts.isPending} onClick={() => exportAccounts.mutate()}>
            Export accounts to a file
          </Button>
          <ImportAccountsButton onReport={onReport} />
        </div>
        {isSignedIn && (
          <div className="space-y-2">
            <Button
              size="sm"
              variant="outline"
              disabled={sendSignIns.isPending}
              onClick={() => sendSignIns.mutate({ send_sign_ins: true }, telling(onReport))}
            >
              {sendSignIns.isPending ? 'Sending…' : 'Send this computer’s sign-ins'}
            </Button>
            <p className="text-xs text-muted-foreground">
              Use this after you sign in to an account again here, so your other computers get the new sign-in.
            </p>
          </div>
        )}
        {problem && <p className="text-destructive" role="alert">{problem.message}</p>}
        {isSignedIn && <ForgetAccountForm onReport={onReport} />}
        {isSignedIn && <SignOutButton />}
        {isSignedIn && <DeleteVaultButton />}
      </div>
    </details>
  );
};

export default MoreVaultActions;
