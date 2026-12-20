// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Signs this computer out of account sync: its token is handed back to Todo
// Tooling and forgotten here. Nothing else is removed.

import React from 'react';
import { Button } from '@/components/ui/button';
import { useSignOut } from './useVault';

const SignOutButton: React.FC = () => {
  const signOut = useSignOut();
  return (
    <div className="space-y-2" data-testid="vault-sign-out">
      <Button size="sm" variant="outline" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
        {signOut.isPending ? 'Signing out…' : 'Sign out of account sync'}
      </Button>
      <p className="text-xs text-muted-foreground">
        This computer stops syncing. Your accounts stay here, and your other computers carry on.
      </p>
      {signOut.error && <p className="text-destructive" role="alert">{signOut.error.message}</p>}
    </div>
  );
};

export default SignOutButton;
