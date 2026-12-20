// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Connecting another app by signing in to it: the server fetches this computer
// a token of its own, so the owner never handles one. The password is typed
// here once, sent on and cleared; it is never kept.

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { signInProblem } from '../vault/vaultLogic';
import { FIELD } from '../vault/vaultStyles';
import { useSignInConnect } from './useConnections';
import type { AppConnection } from './connectionTypes';

interface Props {
  connection: AppConnection;
  onDone: () => void;
  onUseToken: () => void;
  onCancel?: () => void;
}

const SignInConnectForm: React.FC<Props> = ({ connection, onDone, onUseToken, onCancel }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const connect = useSignInConnect();
  const problem = signInProblem(email, password);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (problem) return;
    connect.mutate(
      { app: connection.app, email: email.trim(), password, turnOn: !connection.enabled },
      { onSuccess: onDone, onSettled: () => setPassword('') }
    );
  };
  return (
    <form onSubmit={submit} className="mt-4 space-y-3 text-sm" data-testid={`sign-in-connect-${connection.app}`}>
      <h3 className="font-medium">Sign in to {connection.name} to connect</h3>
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
        The password goes to {connection.name} only and is not kept. This computer gets a token of its own for your
        tasks there, which you can remove in {connection.name}&apos;s Settings.
      </p>
      {connect.isError && <p className="text-destructive" role="alert">{connect.error.message}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={problem !== null || connect.isPending}>
          {connect.isPending ? 'Connecting…' : 'Connect'}
        </Button>
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="button" size="sm" variant="link" className="px-1" onClick={onUseToken}>
          Paste a token instead
        </Button>
        {(email || password) && problem && <span className="text-xs text-muted-foreground">{problem}</span>}
      </div>
    </form>
  );
};

export default SignInConnectForm;
