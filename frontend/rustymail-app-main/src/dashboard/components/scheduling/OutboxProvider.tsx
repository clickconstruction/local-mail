// SPDX-License-Identifier: MPL-2.0
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAccount } from '@/contexts/AccountContext';
import { listScheduled, scheduleKey } from './api';
import { remoteList, useConnection } from './server';
import { moving, needsAttention, OutboxContext } from './outbox';
import ScheduledMail from './ScheduledMail';

export function OutboxProvider({ children }: { children: ReactNode }) {
  const { currentAccount } = useAccount();
  const account = currentAccount?.email_address ?? '';
  const [opened, setOpened] = useState('');
  if (opened && opened !== account) setOpened('');
  const local = useQuery({
    queryKey: [...scheduleKey(account), 'summary'],
    queryFn: ({ signal }) => listScheduled(account, false, signal),
    enabled: !!account, retry: false,
    refetchInterval: q => q.state.data?.some(moving) ? 2500 : 15000,
  });
  const config = useConnection(account);
  const server = config.data;
  const remote = useQuery({
    queryKey: [...scheduleKey(account), 'remote', server?.connection, false],
    queryFn: ({signal}) => remoteList(account, server!, false, signal),
    enabled: !!server, retry: false, gcTime: 0,
    refetchInterval: q => q.state.data?.length ? 15000 : 60000,
  });
  const rows = [...(local.data ?? []), ...(server ? remote.data ?? [] : [])];
  const attention = rows.some(needsAttention) || local.isError || config.isError || remote.isError;
  return <OutboxContext.Provider value={{ count: rows.length, attention, open: () => setOpened(account) }}>
    {children}
    {account && opened === account && <ScheduledMail key={account} account={account} close={() => setOpened('')} />}
  </OutboxContext.Provider>;
}
