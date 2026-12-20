// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The Todo Tooling sign-in that makes this computer its own token. The
// password is typed here once, sent on and cleared; it is never kept.

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useVaultSignIn } from './useVaultSecrets';
import { signInProblem } from './vaultLogic';
import { FIELD } from './vaultStyles';

const VaultSignInForm: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { signIn, isPending, error } = useVaultSignIn();
  const problem = signInProblem(email, password);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (problem) return;
    await signIn({ email: email.trim(), password });
    setPassword('');
  };
  return (
    <form onSubmit={submit} className="space-y-3" data-testid="vault-sign-in">
      <h3 className="font-medium">Sign in to Todo Tooling</h3>
      <label className="block">
        Email
        <input
          type="email"
          autoComplete="off"
          className={FIELD}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <label className="block">
        Password
        <input
          type="password"
          autoComplete="off"
          className={FIELD}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        The password goes to Todo Tooling only and is not kept. This computer gets a token that reaches your locked
        accounts and nothing else in Todo Tooling.
      </p>
      {error && <p className="text-destructive" role="alert">{error.message}</p>}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={problem !== null || isPending}>
          {isPending ? 'Signing in…' : 'Sign in'}
        </Button>
        {(email || password) && problem && <span className="text-xs text-muted-foreground">{problem}</span>}
      </div>
    </form>
  );
};

export default VaultSignInForm;
