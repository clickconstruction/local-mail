// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// What the last sync or import did, in words.

import React from 'react';
import { reportInWords } from './vaultLogic';
import type { SyncReport } from './vaultTypes';

const SyncReportLines: React.FC<{ report: SyncReport }> = ({ report }) => (
  <ul className="space-y-1 break-words" role="status" data-testid="vault-report">
    {reportInWords(report).map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ul>
);

export default SyncReportLines;
