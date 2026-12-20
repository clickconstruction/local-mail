// SPDX-License-Identifier: MPL-2.0
import { createContext, useContext } from 'react';
import type { ScheduledMessage } from './api';
import type { CachedFolderDetail } from '../emailList/types';

export const OutboxContext = createContext({ count: 0, attention: false, open: () => {} });
export const useOutbox = () => useContext(OutboxContext);

export function statusText(row: ScheduledMessage) {
  switch (row.status) {
    case 'pending': return row.retry_count ? 'Retrying' : 'Queued';
    case 'sending': return 'Sending';
    case 'failed': return 'Failed';
    case 'uncertain': return 'Check Sent';
    case 'scheduled': return 'Scheduled';
  }
}

export const needsAttention = (row: ScheduledMessage) => row.status === 'failed' || row.status === 'uncertain';
export const moving = (row: ScheduledMessage) => row.status === 'pending' || row.status === 'sending';

// Never remove a provider mailbox from the sync list, or hide a selected folder,
// an unsynced folder or a parent of nested mailboxes.
export function hideEmptyOutbox(row: CachedFolderDetail | undefined, current: string, names: string[]) {
  return row?.name.toLowerCase() === 'outbox' && row.name !== current && !!row.last_sync &&
    row.total_messages === 0 && row.cached_count === 0 && row.unseen_messages === 0 &&
    !names.some(name => /^outbox[./]/i.test(name));
}
