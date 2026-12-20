// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Deletes the vault at Todo Tooling, after saying what that does and does not
// remove.

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useDeleteVault } from './useVault';

const DeleteVaultButton: React.FC = () => {
  const [isAskingToDelete, setIsAskingToDelete] = useState(false);
  const deleteVault = useDeleteVault();
  const remove = () => deleteVault.mutate(undefined, { onSettled: () => setIsAskingToDelete(false) });
  return (
    <div className="space-y-2" data-testid="vault-delete">
      {deleteVault.error && <p className="text-destructive" role="alert">{deleteVault.error.message}</p>}
      {isAskingToDelete ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>
            Delete the vault at Todo Tooling? Your accounts stay on each computer, and sync turns off here. A computer
            that still syncs will make a new vault.
          </span>
          <Button size="sm" variant="destructive" disabled={deleteVault.isPending} onClick={remove}>
            {deleteVault.isPending ? 'Deleting…' : 'Delete'}
          </Button>
          <Button size="sm" variant="ghost" disabled={deleteVault.isPending} onClick={() => setIsAskingToDelete(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setIsAskingToDelete(true)}>
          Delete the vault at Todo Tooling…
        </Button>
      )}
    </div>
  );
};

export default DeleteVaultButton;
