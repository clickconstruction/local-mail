// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ChevronDown, Pencil, TriangleAlert, SendHorizontal } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { SendMailDialog } from '../SendMailDialog';
import { KeepAwakeButton } from './KeepAwakeButton';
import { setKeepAwake, cancelScheduled, listScheduled, scheduleKey, type ScheduledMessage } from './api';
import { displayTime } from './times';
import { useConnection, names, remoteList, type Connection } from './server';
import { moving, needsAttention, statusText } from './outbox';

export default function ScheduledMail({ account, close }: { account: string; close: () => void }) {
  const [editing, setEditing] = useState<ScheduledMessage>();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<number>();
  const [error, setError] = useState('');
  const client = useQueryClient();
  const list = useQuery({
    queryKey: [...scheduleKey(account), 'details'],
    queryFn: ({ signal }) => listScheduled(account, true, signal),
    enabled: !editing, refetchInterval: q => q.state.data?.some(moving) ? 2500 : 10000, retry: false, gcTime: 0,
  });
  const config = useConnection(account);
  const server = config.data;
  const remote = useQuery({
    queryKey: [...scheduleKey(account), 'remote', server?.connection, true],
    queryFn: ({signal}) => remoteList(account, server!, true, signal),
    enabled: !!server && !editing, refetchInterval: 15000, retry: false, gcTime: 0,
  });
  const rows = [...(list.data ?? []), ...(remote.data ?? [])].sort((a,b) => Number(needsAttention(b)) - Number(needsAttention(a)) || a.at - b.at);
  async function toggleAwake(id: number, enabled: boolean) {
    setBusy(true);
    setError('');
    try {
      await setKeepAwake(account, id, enabled);
    } catch {
      setError('Could not change sleep prevention. Check Outbox.');
    } finally {
      await client.invalidateQueries({ queryKey: scheduleKey(account) });
      setBusy(false);
    }
  }
  async function cancel(id: number, source?: Connection) {
    setBusy(true);
    setError('');
    try {
      await cancelScheduled(account, id, source);
    } catch {
      setError('Cancellation unconfirmed. Check Outbox and Sent.');
    } finally {
      await client.invalidateQueries({ queryKey: scheduleKey(account) });
      setBusy(false);
      setConfirm(undefined);
    }
  }
  if (editing) return <SendMailDialog open accountEmail={account} scheduled={editing}
    onOpenChange={next => { if (!next) setEditing(undefined); }} />;
  return (
    <Dialog open onOpenChange={next => { if (!next) close(); }}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-3 sm:max-w-xl">
        <DialogHeader className="pr-6">
          <DialogTitle>Outbox</DialogTitle>
          <DialogDescription className="truncate">{account}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 divide-y overflow-y-auto text-sm [overflow-wrap:anywhere]">
          {config.isError && <Button variant="ghost" onClick={() => config.refetch()}>Couldn’t check delivery settings. Retry</Button>}
          {server && remote.isError && <Button variant="ghost" onClick={() => remote.refetch()}>Server unavailable. Retry</Button>}
          {list.isError &&
            <Button variant="ghost" onClick={() => list.refetch()}>Couldn’t load Outbox. Retry</Button>}
          {!rows.length && (list.isPending || (server && remote.isPending)) ? <p>Loading…</p> :
            !rows.length && !config.isError && !remote.isError && !list.isError ? <p className="py-4 text-muted-foreground">No messages waiting to send.</p> :
            rows.map(row => {
            const { id, message, status, at } = row;
            const Icon = needsAttention(row) ? TriangleAlert : moving(row) ? SendHorizontal : CalendarClock;
            return <section key={id} className="py-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className={'inline-flex items-center gap-1.5 font-medium ' + (needsAttention(row) ? 'text-amber-600 dark:text-amber-400' : 'text-primary')}>
                  <Icon className="size-4" />{statusText(row)}
                </span>
                <span className="text-muted-foreground">{displayTime(at)}</span>
                <span className="ml-auto text-muted-foreground">{row.server ? names[row.server.kind] : 'This Mac'}</span>
              </div>
              <details className="mt-2">
                <summary className="group flex cursor-pointer items-center gap-2">
                  <div className="min-w-0 flex-1"><p className="truncate font-semibold">{message.subject}</p>
                    <p className="truncate text-muted-foreground">To {message.to.join(', ')}</p>
                  </div>
                  <ChevronDown className="size-4 group-open:rotate-180" />
                </summary>
                <div className="mt-2 rounded-md bg-muted p-3">
                  <p>To {message.to.join(', ')}</p>
                  {!!message.cc?.length && <p>Cc {message.cc.join(', ')}</p>}
                  {!!message.bcc?.length && <p>Bcc {message.bcc.join(', ')}</p>}
                  <p className="mt-3 whitespace-pre-wrap">{message.body}</p>
                </div>
              </details>
              {status !== 'failed' && row.keep_awake && !row.awake_active &&
                <p role="alert" className="mt-2 text-amber-600">Sleep prevention unavailable. Keep this Mac awake for delivery.</p>}
              {status === 'uncertain' && <p role="alert" className="mt-2">Delivery unconfirmed. Check Sent before retrying.</p>}
              {status === 'failed' && <p role="alert" className="mt-2">Send failed. Check Sent before trying again.</p>}
              <div className="mt-2 flex flex-wrap items-center gap-1 empty:hidden">
                {!row.server && row.scheduled !== false && status !== 'failed' && confirm !== id && <KeepAwakeButton enabled={!!row.keep_awake}
                  disabled={busy} onChange={next => toggleAwake(id, next)} />}
                {status === 'scheduled' || status === 'failed' || status === 'uncertain' ? <>
                  {confirm === id ? <>
                    <span>{status !== 'scheduled' ? 'Remove this record?' : 'Discard this scheduled email?'}</span>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm(undefined)}>Keep</Button>
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => cancel(id, row.server)}>Discard</Button>
                  </> : <>
                    {status === 'scheduled' && <Button variant="secondary" size="sm" disabled={busy}
                      onClick={() => { setConfirm(undefined); setEditing(row); }}><Pencil />Edit or reschedule</Button>}
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirm(id)}>
                      {status !== 'scheduled' ? 'Remove' : 'Cancel send'}
                    </Button>
                  </>}
                </> : null}
              </div>
            </section>;
          })}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {rows.some(row => !row.server && row.status === 'scheduled') &&
          <p className="border-t pt-3 text-xs text-muted-foreground">Keep Local Mail running and this Mac awake for local schedules.</p>}
      </DialogContent>
    </Dialog>
  );
}
