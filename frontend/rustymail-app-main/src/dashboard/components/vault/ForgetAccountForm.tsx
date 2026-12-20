// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Removes one account from every computer that syncs, this one included. It
// asks for the address, then asks once more before doing it.

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useForgetAccount } from './useVault';
import { forgetProblem } from './vaultLogic';
import { FIELD } from './vaultStyles';
import type { ReportHandler } from './vaultTypes';

const ForgetAccountForm: React.FC<{ onReport: ReportHandler }> = ({ onReport }) => {
  const [address, setAddress] = useState('');
  const [isAskingToRemove, setIsAskingToRemove] = useState(false);
  const forget = useForgetAccount();
  const problem = forgetProblem(address);
  const ask = (event: React.FormEvent) => {
    event.preventDefault();
    if (!problem) setIsAskingToRemove(true);
  };
  const remove = () =>
    forget.mutate(address.trim(), {
      onSuccess: (report) => {
        setAddress('');
        onReport(report);
      },
      onError: () => onReport(null),
      onSettled: () => setIsAskingToRemove(false),
    });
  return (
    <form onSubmit={ask} className="space-y-2" data-testid="vault-forget">
      <label className="block">
        Remove an account from every computer
        <input
          type="email"
          className={FIELD}
          value={address}
          disabled={isAskingToRemove}
          onChange={(event) => setAddress(event.target.value)}
          placeholder="The account’s address"
        />
      </label>
      {forget.error && <p className="text-destructive" role="alert">{forget.error.message}</p>}
      {isAskingToRemove ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="break-all">Remove {address.trim()} from every computer that syncs, this one included?</span>
          <Button type="button" size="sm" variant="destructive" disabled={forget.isPending} onClick={remove}>
            {forget.isPending ? 'Removing…' : 'Remove'}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={forget.isPending} onClick={() => setIsAskingToRemove(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Button type="submit" size="sm" variant="ghost" disabled={problem !== null}>
            Remove…
          </Button>
          {address && problem && <span className="text-xs text-muted-foreground">{problem}</span>}
        </div>
      )}
    </form>
  );
};

export default ForgetAccountForm;
