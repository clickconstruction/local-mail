// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The two ways a computer gets its recovery key: the first computer makes
// one, every other computer is given the one the first made.

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useEnterRecoveryKey } from './useVaultSecrets';
import { recoveryKeyProblem } from './vaultLogic';
import { FIELD } from './vaultStyles';

const RecoveryKeySetup: React.FC<{ onMake: () => void; isMaking: boolean }> = ({ onMake, isMaking }) => {
  const [typedKey, setTypedKey] = useState('');
  const { enter, isPending, error } = useEnterRecoveryKey();
  const problem = recoveryKeyProblem(typedKey);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (problem) return;
    if (await enter(typedKey)) setTypedKey('');
  };
  return (
    <div className="space-y-4" data-testid="recovery-key-setup">
      <div className="space-y-2">
        <h3 className="font-medium">Recovery key</h3>
        <p className="text-muted-foreground">
          Your accounts are locked with a recovery key before they leave this computer. If this is your first computer,
          make one.
        </p>
        <Button type="button" size="sm" disabled={isMaking} onClick={onMake}>
          {isMaking ? 'Making…' : 'Make a recovery key'}
        </Button>
      </div>
      <form onSubmit={submit} className="space-y-2">
        <label className="block">
          Or enter the recovery key from another computer
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            className={`${FIELD} font-mono`}
            value={typedKey}
            onChange={(event) => setTypedKey(event.target.value)}
          />
        </label>
        {error && <p className="text-destructive" role="alert">{error.message}</p>}
        <div className="flex items-center gap-2">
          <Button type="submit" size="sm" variant="outline" disabled={problem !== null || isPending}>
            {isPending ? 'Checking…' : 'Use this key'}
          </Button>
          {typedKey && problem && <span className="text-xs text-muted-foreground">{problem}</span>}
        </div>
      </form>
    </div>
  );
};

export default RecoveryKeySetup;
