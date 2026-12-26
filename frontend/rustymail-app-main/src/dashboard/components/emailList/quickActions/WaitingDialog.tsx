// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// "Waiting on someone" asked from a mail's row: who it waits on and what to keep track
// of. It is the Process screen's own Delegate panel, so both ask the same questions.

import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import DecisionPanel, { type DecisionDetails } from '../../process/DecisionPanel';
import type { Email } from '../types';

interface WaitingDialogProps {
  /** The mail being asked about; null while the dialog is closed. */
  email: Email | null;
  /** The folders the mail could be filed in while it waits. */
  folders: string[];
  isBusy: boolean;
  onConfirm: (details: DecisionDetails) => void;
  onClose: () => void;
}

// No folder is suggested for a mail asked about from its row, so none is remembered to forget.
const nothingToForget = () => undefined;

export const WaitingDialog: React.FC<WaitingDialogProps> = ({ email, folders, isBusy, onConfirm, onClose }) => (
  <Dialog open={email !== null} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>Waiting on someone</DialogTitle>
        <DialogDescription className="truncate">{email?.subject || '(No subject)'}</DialogDescription>
      </DialogHeader>
      {email && (
        <DecisionPanel
          key={email.uid}
          mode="delegate"
          item={{ subject: email.subject ?? '', from_name: email.from_name, from_address: email.from_address, folders: [] }}
          allFolders={folders}
          isBusy={isBusy}
          onConfirm={onConfirm}
          onCancel={onClose}
          onForgetFolder={nothingToForget}
        />
      )}
    </DialogContent>
  </Dialog>
);
