// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The recovery key, on screen until the person closes it. Whoever shows this
// box forgets the key when it closes.

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';

type CopyOutcome = 'copied' | 'failed' | null;

const RecoveryKeyBox: React.FC<{ recoveryKey: string; onClose: () => void }> = ({ recoveryKey, onClose }) => {
  const [copyOutcome, setCopyOutcome] = useState<CopyOutcome>(null);
  const copy = () =>
    navigator.clipboard.writeText(recoveryKey).then(
      () => setCopyOutcome('copied'),
      () => setCopyOutcome('failed')
    );
  return (
    <div className="space-y-2 rounded-md border border-border p-3" data-testid="recovery-key-box">
      <h3 className="font-medium">Your recovery key</h3>
      <code className="block select-all break-words rounded-md border border-border bg-background px-3 py-2 font-mono">
        {recoveryKey}
      </code>
      <p className="text-xs text-muted-foreground">
        This key is the only way to open your accounts on another computer. Todo Tooling cannot recover it. Keep it
        somewhere safe.
      </p>
      {copyOutcome === 'failed' && (
        <p className="text-destructive" role="alert">The key could not be copied. Select it and copy it yourself.</p>
      )}
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={copy}>
          {copyOutcome === 'copied' ? 'Copied' : 'Copy'}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
};

export default RecoveryKeyBox;
