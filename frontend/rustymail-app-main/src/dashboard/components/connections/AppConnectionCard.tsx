// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// One app this one can talk to: what connecting it gets you, the way to
// connect it (signing in, or a token of your own), and, once connected, how the
// connection stands, the switch that pauses it and the buttons to try, redo
// and remove it.

import React, { useState } from 'react';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import ConnectForm from './ConnectForm';
import SignInConnectForm from './SignInConnectForm';
import { canDisconnect, canSwitch, connectionStanding, showsSwitch, type ConnectionTone } from './connectionLogic';
import { useDisconnect, useSwitchApp, useTestConnection } from './useConnections';
import type { AppConnection } from './connectionTypes';

const TONE: Record<ConnectionTone, string> = {
  working: 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400',
  problem: 'border-destructive/50 text-destructive',
  off: 'border-border text-muted-foreground',
};
const WHEN = 'd MMM yyyy, HH:mm';
const when = (time: string | null) => (time ? format(new Date(time), WHEN) : null);

const Connected: React.FC<{ connection: AppConnection; onChange: () => void }> = ({ connection, onChange }) => {
  const [isAskingToDisconnect, setIsAskingToDisconnect] = useState(false);
  const tryIt = useTestConnection();
  const disconnect = useDisconnect();
  const checked = when(connection.checked_at);
  return (
    <div className="mt-4 space-y-3 text-sm">
      <dl className="grid grid-cols-[7rem_1fr] gap-y-1 text-muted-foreground">
        <dt>Address</dt>
        <dd className="break-all text-foreground">{connection.url}</dd>
        {connection.set_in === 'settings' && (
          <>
            <dt>Set up</dt>
            <dd className="text-foreground">In the server&apos;s settings, not on this screen</dd>
          </>
        )}
        {when(connection.connected_at) && (
          <>
            <dt>Connected</dt>
            <dd className="text-foreground">{when(connection.connected_at)}</dd>
          </>
        )}
        {checked && (
          <>
            <dt>Last tried</dt>
            <dd className="text-foreground" data-testid="last-tried">
              {checked}: {connection.last_error ?? 'working'}
            </dd>
          </>
        )}
      </dl>
      {(tryIt.error ?? disconnect.error) && (
        <p className="text-destructive" role="alert">{(tryIt.error ?? disconnect.error)?.message}</p>
      )}
      {isAskingToDisconnect ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>Disconnect? The lists stay here, and cards already in {connection.name} stay there.</span>
          <Button size="sm" variant="destructive" disabled={disconnect.isPending} onClick={() => disconnect.mutate(connection.app)}>
            Disconnect
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setIsAskingToDisconnect(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={tryIt.isPending} onClick={() => tryIt.mutate(connection.app)}>
            {tryIt.isPending ? 'Trying…' : 'Test'}
          </Button>
          <Button size="sm" variant="outline" onClick={onChange}>
            Connect again
          </Button>
          {canDisconnect(connection) && (
            <Button size="sm" variant="ghost" onClick={() => setIsAskingToDisconnect(true)}>
              Disconnect…
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

// The switch that pauses a connection and resumes it.
const OnOff: React.FC<{ connection: AppConnection }> = ({ connection }) => {
  const switchApp = useSwitchApp();
  const label = `Use ${connection.name}`;
  return (
    <div className="mt-3 text-sm">
      <label className="flex items-center gap-2">
        <Switch
          checked={connection.enabled}
          disabled={!canSwitch(connection) || switchApp.isPending}
          onCheckedChange={(enabled) => switchApp.mutate({ app: connection.app, enabled })}
          aria-label={label}
          data-testid="connection-switch"
        />
        <span>{label}</span>
      </label>
      {!connection.enabled && (
        <p className="mt-2 text-muted-foreground">
          Paused. Nothing is sent to {connection.name} until you turn it on; your connection is kept.
        </p>
      )}
      {switchApp.error && (
        <p className="mt-2 text-destructive" role="alert">{switchApp.error.message}</p>
      )}
    </div>
  );
};

// Connecting: by signing in where the app allows it, or with a token of the
// owner's own. Either way one press connects; nothing has to be switched on first.
const SetUp: React.FC<{ connection: AppConnection; onDone: () => void; onCancel?: () => void }> = ({
  connection,
  onDone,
  onCancel,
}) => {
  const [isUsingToken, setIsUsingToken] = useState(!connection.signs_in);
  return isUsingToken ? (
    <ConnectForm
      connection={connection}
      onDone={onDone}
      onCancel={onCancel}
      onSignIn={connection.signs_in ? () => setIsUsingToken(false) : undefined}
    />
  ) : (
    <SignInConnectForm connection={connection} onDone={onDone} onCancel={onCancel} onUseToken={() => setIsUsingToken(true)} />
  );
};

const AppConnectionCard: React.FC<{ connection: AppConnection }> = ({ connection }) => {
  const [isChanging, setIsChanging] = useState(false);
  const standing = connectionStanding(connection);
  return (
    <section className="rounded-lg border border-border bg-card p-5" data-testid={`connection-${connection.app}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">{connection.name}</h2>
        <span className={`rounded-full border px-2 py-0.5 text-xs ${TONE[standing.tone]}`} data-testid="connection-standing">
          {standing.label}
        </span>
      </div>
      <p className="mt-1 break-words text-sm text-muted-foreground" data-testid="connection-summary">
        {connection.summary}
      </p>
      <details className="mt-2 text-sm text-muted-foreground">
        <summary className="cursor-pointer select-none">What is sent</summary>
        <p className="mt-1 break-words">{connection.what_it_does}</p>
      </details>
      {showsSwitch(connection) && <OnOff connection={connection} />}
      {connection.paused ? null : connection.connected && !isChanging ? (
        <Connected connection={connection} onChange={() => setIsChanging(true)} />
      ) : (
        <SetUp
          connection={connection}
          onDone={() => setIsChanging(false)}
          onCancel={connection.connected ? () => setIsChanging(false) : undefined}
        />
      )}
    </section>
  );
};

export default AppConnectionCard;
