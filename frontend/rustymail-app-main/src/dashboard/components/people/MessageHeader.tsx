// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, CodeXml, Mail } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import type { Email } from '../EmailBody';
import { SendMailDialog } from '../SendMailDialog';
import ContactDialog from './ContactDialog';
import { cachedMetadata, mailbox, visibleBcc, type HeaderData } from './metadata';
import { lookup } from './lookup';
import { CopyButton } from './common';

const icon = 'inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground';
type Props = { email: Email; subject: string; date: string; folder: string; account: string; accountEmail: string };

function RecipientRow({ label, addresses, empty, source, onContact }: {
  label: string;
  addresses?: string[];
  empty: string;
  source?: string;
  onContact: (address: string) => void;
}) {
  const [all, setAll] = useState(false);
  const values = addresses ?? [];
  const limit = 3;
  return <>
    <dt className="font-medium text-muted-foreground">{label}</dt>
    <dd className="min-w-0">
      {!values.length && <span className="text-muted-foreground">{empty}</span>}
      {values.slice(0, all ? values.length : limit).map((value, index) => {
        const address = mailbox(value);
        return <span key={index}>
          {index > 0 && <span className="text-muted-foreground">, </span>}
          {address ? <button type="button" className="max-w-full text-left align-top hover:text-primary hover:underline [overflow-wrap:anywhere]"
            title={'View correspondence with ' + address} onClick={() => onContact(address)}>{value}</button> : value}
        </span>;
      })}
      {values.length > limit && <button type="button" className="ml-2 text-xs font-medium text-primary hover:underline"
        aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? 'Show less' : '+' + (values.length - limit) + ' more'}
      </button>}
      {source && <span className="ml-2 text-xs text-muted-foreground">{source}</span>}
    </dd>
  </>;
}

export default function MessageHeader({ email, subject, date, folder, account, accountEmail }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [raw, setRaw] = useState(false);
  const [contact, setContact] = useState('');
  const [compose, setCompose] = useState('');
  const query = useQuery({
    queryKey: ['message-headers', account, folder, email.uid, email.message_id],
    enabled: raw && !!email.message_id, gcTime: 0, staleTime: Infinity, retry: false,
    queryFn: ({ signal }) => lookup<HeaderData>('headers', {
      account_id: account, folder, uid: email.uid, message_id: email.message_id,
    }, signal),
  });
  const headers = query.data?.headers;
  const bcc = visibleBcc(email.bcc_addresses, query.data);
  const localBcc = !headers?.bcc?.length && !email.bcc_addresses?.length && bcc.length > 0;
  const sender = email.from_address || '';
  function openContact(address: string) {
    setRaw(false);
    setContact(address);
  }
  const emptyRecipient = headers ? 'Not listed' : query.isFetching ? 'Checking…' : 'Unavailable';
  function person(value: string, display?: string) {
    const address = mailbox(value);
    const label = display || value || 'Unknown sender';
    if (!address) return <span className="truncate">{label}</span>;
    const history = 'View correspondence with ' + address;
    const write = 'Email ' + address;
    return <span className="inline-flex min-w-0 max-w-full items-center gap-0.5">
      <button className={display ? 'truncate hover:text-primary hover:underline' : 'min-w-0 text-left [overflow-wrap:anywhere] hover:text-primary hover:underline'}
        title={history} aria-label={history} onClick={() => setContact(address)}>{label}</button>
      <button className={icon} title={write} aria-label={write} onClick={() => setCompose(address)}><Mail className="size-3.5" /></button>
    </span>;
  }
  function row(label: string, values?: string[] | null) {
    if (!values?.length) return null;
    return <>
      <dt className="py-1 text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-wrap gap-x-3">{values.map((value, i) =>
        <span key={i} className="inline-flex max-w-full items-center">{person(value)}</span>)}</dd>
    </>;
  }
  return <header className="px-4 py-3">
    <h2 className="text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{subject}</h2>
    <div className="mt-1 flex items-center gap-0.5 text-sm text-muted-foreground">
      {person(sender, email.from_name || sender || 'Unknown sender')}
      <button className={icon} title="Message details" aria-label="Message details" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}><ChevronDown className={'size-4 ' + (expanded ? 'rotate-180' : '')} /></button>
      <span className="ml-auto truncate pl-2 text-xs" title={date}>{date}</span>
      <button className={icon} title="Raw metadata" aria-label="Raw metadata" onClick={() => setRaw(true)}><CodeXml className="size-4" /></button>
    </div>
    {expanded && <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-sm">
      {row('From', sender ? [sender] : [])}
      {row('Reply-To', headers?.reply_to)}
      {row('To', email.to_addresses)}
      {row('Cc', email.cc_addresses)}
      {bcc.length ? row(localBcc ? 'Bcc (sent record)' : 'Bcc', bcc) : <>
        <dt className="py-1 text-muted-foreground">Bcc</dt>
        <dd className="py-1 text-muted-foreground">{headers ? 'Not included in this copy.' :
          <button className="hover:underline" onClick={() => setRaw(true)}>Check original headers</button>}</dd>
      </>}
    </dl>}
    {raw && <Dialog open onOpenChange={setRaw}>
      <DialogContent className="flex max-h-[85vh] min-w-0 flex-col gap-3 sm:max-w-2xl">
        <DialogHeader className="pr-6">
          <DialogTitle>Raw metadata</DialogTitle>
          <DialogDescription className="truncate">{subject}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto text-sm [overflow-wrap:anywhere]">
          <dl aria-label="Recipients" className="mb-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-b pb-3 leading-5">
            <RecipientRow label="To" addresses={headers?.to ?? email.to_addresses}
              empty={emptyRecipient} onContact={openContact} />
            <RecipientRow label="Cc" addresses={headers?.cc ?? email.cc_addresses}
              empty={emptyRecipient} onContact={openContact} />
            <RecipientRow label="Bcc" addresses={bcc} onContact={openContact}
              source={localBcc ? 'From sent record' : undefined}
              empty={headers ? 'Not included in this copy.' : emptyRecipient} />
          </dl>
          {headers?.raw ? <section>
            <div className="flex flex-wrap items-center justify-between"><strong>Original headers</strong>
              <CopyButton label="Copy headers" text={headers.raw} /></div>
            <pre className="max-h-[40vh] overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{headers.raw}</pre>
          </section> : <p role="status" className="text-muted-foreground">
            {query.isFetching ? 'Loading original headers…' : 'Original headers unavailable. Showing saved details.'}
            {!query.isFetching && email.message_id && <button className="ml-2 text-primary" onClick={() => query.refetch()}>Retry</button>}
          </p>}
          <details className="mt-3" open={!headers?.raw}>
            <summary className="cursor-pointer font-medium">Saved metadata</summary>
            <pre className="mt-2 whitespace-pre-wrap rounded-md bg-muted p-3 text-xs">{cachedMetadata(email, folder)}</pre>
          </details>
        </div>
      </DialogContent>
    </Dialog>}
    {contact && <ContactDialog address={contact} account={account} close={() => setContact('')}
      write={() => { setContact(''); setCompose(contact); }} />}
    {compose && <SendMailDialog open accountEmail={accountEmail} composeTo={compose}
      onOpenChange={open => { if (!open) setCompose(''); }} />}
  </header>;
}
