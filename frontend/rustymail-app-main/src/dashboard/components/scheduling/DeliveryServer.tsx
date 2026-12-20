// SPDX-License-Identifier: MPL-2.0
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cloud, Database, Laptop, Server, ExternalLink, Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { delivery, useConnection, configKey, names, type Kind, type Connection, type Health } from './server';

const cloud = import.meta.env.VITE_LOCAL_MAIL_CLOUD_URL as string | undefined;
const hints = {
  cloud: cloud ? 'Managed hosting · subscription' : 'Managed hosting · not available yet',
  docker: 'Your own Docker deployment',
  supabase: 'Your project and scheduled function',
};
function normalize(raw: string, kind: Kind) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return '';
    if (kind === 'supabase' && url.pathname === '/') url.pathname = '/functions/v1/delivery';
    return url.href.replace(/\/+$/, '');
  } catch { return ''; }
}

type Props = { account: string; chosen?: Connection; choose?: (server?: Connection) => void; disabled?: boolean };
export function DeliveryServer(props: Props) {
  const [open, setOpen] = useState(false);
  const { account, chosen, choose, disabled } = props;
  return <Dialog open={open} onOpenChange={setOpen}>
    <Button size="sm" variant="ghost" type="button" disabled={disabled || !account}
      title="Send Later delivery settings" className="h-7 shrink-0 gap-1 px-2 text-[13px]" onClick={() => setOpen(true)}>
      {choose && !chosen ? <Laptop /> : <Server />}
      {choose ? chosen ? names[chosen.kind] : 'This Mac' : 'Server'}{choose && <ChevronDown />}
    </Button>
    {open && <Settings key={account} {...props} close={() => setOpen(false)} />}
  </Dialog>;
}

function Settings({ account, chosen, choose, close }: Props & { close: () => void }) {
  const client = useQueryClient();
  const config = useConnection(account);
  const server = config.data;
  const [kind, setKind] = useState<Kind>();
  const [raw, setRaw] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [billing, setBilling] = useState('');
  const endpoint = kind ? normalize(kind === 'cloud' ? cloud ?? '' : raw, kind) : '';
  const status = useQuery({
    queryKey: ['delivery-status', account, server?.connection], enabled: !!server, retry: false,
    queryFn: ({signal}) => delivery<Health>(account, 'status', { connection: server?.connection }, signal)
  });
  async function action(op: 'connect' | 'disconnect' | 'checkout' | 'portal') {
    setBusy(true);
    setError('');
    try {
      const result = await delivery<{url?: string}>(account, op, op === 'connect'
        ? { kind, endpoint, code: code.trim() } : { connection: server?.connection });
      if (result.url) {
        setBilling(result.url);
      } else {
        setKind(undefined);
        setCode('');
        await client.invalidateQueries({ queryKey: configKey(account) });
        if (op === 'disconnect' && chosen) { choose?.(); close(); }
      }
    } catch {
      setError(op === 'disconnect' ? 'Check the server and clear scheduled messages before disconnecting.' :
        op === 'connect' ? 'Check the address, pairing code and signed-in mailbox. Request a fresh code if needed.' :
        'Billing is unavailable. No changes were confirmed.');
    } finally { setBusy(false); }
  }
  const ready = status.data?.active && status.data.healthy && !status.isError && !status.isFetching;
  return <DialogContent className="max-h-[90vh] gap-2.5 overflow-y-auto p-5 sm:max-w-[460px]">
    <DialogHeader>
      <DialogTitle>Send Later delivery</DialogTitle>
      <DialogDescription className="truncate">{account}</DialogDescription>
    </DialogHeader>
    <div className="flex items-center gap-3 rounded-lg border p-3 text-sm">
      <Laptop className="size-5 text-muted-foreground" />
      <div className="flex-1"><strong>This Mac</strong><p className="text-xs text-muted-foreground">Free · Keep Local Mail open and awake.</p></div>
      {chosen && choose ? <Button type="button" size="sm" variant="secondary" onClick={() => {choose();close();}}>Use Mac</Button> :
        <span className="flex items-center gap-1 text-xs text-primary"><Check className="size-4" />Default</span>}
    </div>
    <p className="text-sm font-medium">Send while this Mac is asleep</p>
    {config.isPending ? <p>Checking settings…</p> : config.isError ?
      <Button type="button" variant="outline" onClick={() => config.refetch()}>Retry loading server settings</Button> :
      server ? <div className="space-y-3 rounded-lg border p-3 text-sm">
        <div className="flex items-center gap-2"><Server className="size-4 text-primary" /><strong>{names[server.kind]}</strong></div>
        <p className="break-all text-xs text-muted-foreground">{server.endpoint}</p>
        <p role="status">{status.isFetching ? 'Checking connection…' : status.isError ? 'Server unavailable. Check your connection.' :
          !status.data?.healthy ? 'Delivery worker offline. Check the schedule on your server.' :
          !status.data.active ? 'A subscription is required for new messages.' : 'Connected · Ready to schedule'}</p>
        <div className="flex flex-wrap gap-1">
          {choose && <Button size="sm" type="button" disabled={!ready || busy} onClick={() => {choose(server);close();}}>Use for this email</Button>}
          <Button size="sm" type="button" variant="secondary" disabled={busy} onClick={() => status.refetch()}>Check connection</Button>
          {server.kind === 'cloud' && status.data && <Button size="sm" type="button" disabled={busy}
            onClick={() => action(status.data.active ? 'portal' : 'checkout')}>{status.data.active ? 'Manage plan' : 'Subscribe'}</Button>}
          {!choose && <Button size="sm" type="button" variant="ghost" disabled={busy} onClick={() => action('disconnect')}>Disconnect</Button>}
        </div>
        {billing && <a href={billing} target="_blank" rel="noreferrer" className="block text-primary">Continue to Stripe ↗</a>}
        {server.kind === 'cloud' && <p className="text-xs">Disconnecting does not cancel billing. Manage your plan first.</p>}
      </div> : <>
        <div className="divide-y rounded-lg border">
          {(['cloud','docker','supabase'] as const).map(k => {
            const Icon = k === 'cloud' ? Cloud : k === 'docker' ? Server : Database;
            return <button type="button" key={k} aria-pressed={kind === k} disabled={busy || (k === 'cloud' && !cloud)}
              onClick={() => {setKind(k);setRaw('');setCode('');setError('');}}
              className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted disabled:opacity-60 aria-pressed:bg-primary/10">
              <Icon className="size-5 text-primary" /><span className="flex-1 font-medium">{names[k]}
                <span className="block text-xs font-normal text-muted-foreground">{hints[k]}</span></span>
              {kind === k && <Check className="size-4 text-primary" />}
            </button>;
          })}
        </div>
        {kind && <div className="space-y-2 text-sm">
          {kind !== 'cloud' && <>
            <label htmlFor="delivery-url">{kind === 'supabase' ? 'Supabase project URL' : 'Delivery server URL'}</label>
            <Input id="delivery-url" type="url" disabled={busy} value={raw} onChange={e => {setRaw(e.target.value); setCode('');}}
              placeholder={kind === 'supabase' ? 'https://project.supabase.co' : 'https://mail.example.com'} />
            <p className="text-xs text-muted-foreground">{kind === 'supabase' ?
              'Deploy the Local Mail delivery function, migration and cron job first. Never paste your database or service key.' :
              'Run the Local Mail delivery container behind HTTPS. For SMTP, use its device key.'}</p>
          </>}
          {endpoint && <div className="flex gap-3">
            {['microsoft','google'].map(p => <a key={p} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1 text-primary" href={endpoint + '/authorize?provider=' + p}>
              {p === 'google' ? 'Google' : 'Microsoft'} <ExternalLink className="size-3" /></a>)}
          </div>}
          <Input aria-label="Pairing code" placeholder="Pairing code" autoComplete="off" type="password" value={code}
            disabled={busy} onChange={e => setCode(e.target.value)} />
          <Button type="button" className="w-full" disabled={busy || !endpoint || code.trim().length < 32}
            onClick={() => action('connect')}>{busy ? 'Connecting…' : 'Connect server'}</Button>
        </div>}
      </>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <p className="text-xs leading-relaxed text-muted-foreground">A connected server can send as you and read scheduled mail, including Bcc. Your inbox stays local.</p>
  </DialogContent>;
}
