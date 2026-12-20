// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Takes in the accounts from a file another computer exported. The file is
// opened with this computer's recovery key.

import React, { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { telling, useImportAccounts } from './useVault';
import type { ReportHandler } from './vaultTypes';

// The kind of file "Export accounts to a file" saves.
const ACCOUNTS_FILE_TYPE = '.lmvault';

const ImportAccountsButton: React.FC<{ onReport: ReportHandler }> = ({ onReport }) => {
  const filePicker = useRef<HTMLInputElement>(null);
  const importAccounts = useImportAccounts();
  const chosen = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Cleared so that choosing the same file again is noticed.
    event.target.value = '';
    if (file) importAccounts.mutate(file, telling(onReport));
  };
  return (
    <>
      <input
        ref={filePicker}
        type="file"
        accept={ACCOUNTS_FILE_TYPE}
        className="hidden"
        onChange={chosen}
        data-testid="vault-import-file"
      />
      <Button size="sm" variant="outline" disabled={importAccounts.isPending} onClick={() => filePicker.current?.click()}>
        {importAccounts.isPending ? 'Importing…' : 'Import accounts from a file'}
      </Button>
      {importAccounts.error && (
        <p className="basis-full text-destructive" role="alert">{importAccounts.error.message}</p>
      )}
    </>
  );
};

export default ImportAccountsButton;
