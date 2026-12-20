// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Mail } from 'lucide-react';
import DOMPurify from 'dompurify';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { authFetch } from '../../api/authFetch';
import { API_BASE_URL } from '../../../config/api';
import { useMailFolders } from '../emailList/useCachedFolders';
import { lookup } from './lookup';
import { CopyButton } from './common';

type Entry = { folder: string; uid: number; message_id: string | null; subject: string | null; date: string | null };
type Page = { messages: Entry[]; more: boolean };
type Props = { address: string; account: string; write: () => void; close: () => void };

function Preview({ account, entry }: { account: string; entry: Entry }) {
  const message = useQuery({
    queryKey: ['contact-preview', account, entry.folder, entry.uid, entry.message_id],
    gcTime: 0, retry: false, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const res = await authFetch(API_BASE_URL + '/dashboard/mcp/execute', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: 'get_email_by_uid', parameters: {
          account_id: account, folder: entry.folder, uid: entry.uid,
        } }),
      });
      if (!res.ok) throw new Error();
      const result = await res.json();
      const mail = result?.data ?? result;
      if (mail?.uid !== entry.uid || mail.message_id !== entry.message_id) throw new Error();
      if (mail.body_text?.trim()) return mail.body_text as string;
      const fragment = DOMPurify.sanitize(mail.body_html || '', { RETURN_DOM_FRAGMENT: true, ALLOWED_TAGS: [] });
      return fragment.textContent?.trim() || 'No text is cached for this message.';
    },
  });
  return <div className="whitespace-pre-wrap p-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
    {message.isPending ? 'Loading…' : message.isError ? 'This message is no longer available.' : message.data}
  </div>;
}

export default function ContactDialog({ address, account, write, close }: Props) {
  const [sent, setSent] = useState(true);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState('');
  const folders = useMailFolders(account);
  const sentFolder = sent ? folders.data?.sentPath : undefined;
  const ready = !sent || !!sentFolder;
  const page = useQuery({
    queryKey: ['contact-mail', account, address, sent, sentFolder, offset],
    enabled: ready, gcTime: 0, retry: false, refetchOnWindowFocus: false,
    queryFn: ({ signal }) => lookup<Page>('contact', {
      account_id: account, address, sent, sent_folder: sentFolder, offset,
    }, signal),
  });
  function go(next: number) {
    setOffset(next);
    setSelected('');
  }
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="flex max-h-[85vh] min-w-0 flex-col gap-3 sm:max-w-xl">
      <DialogHeader className="pr-6">
        <DialogTitle className="[overflow-wrap:anywhere]">{address}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">Mail synced to {account}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-1">
        <Button size="sm" onClick={write}><Mail />New email</Button>
        <CopyButton text={address} label="Copy address" />
      </div>
      <div className="flex items-center gap-1 border-b">
        {[true, false].map(value => <button key={String(value)} aria-pressed={sent === value}
          className="border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:text-foreground"
          onClick={() => { setSent(value); go(0); }}>{value ? 'From me' : 'From them'}</button>)}
      </div>
      <div key={String(sent) + offset} className="min-h-0 divide-y overflow-y-auto text-sm">
        {!ready && !folders.isPending ? <p className="py-4">Open Sent in Mail to sync this account’s sent messages.</p>
          : page.isPending ? <p role="status">Loading messages…</p>
          : page.isError ? <Button variant="ghost" onClick={() => page.refetch()}>Couldn’t load messages. Retry</Button>
          : !page.data.messages.length ? <p className="py-4 text-muted-foreground">
            {sent ? 'No synced mail to this address in Sent.' : 'No synced mail from this address.'}</p>
          : page.data.messages.map(entry => {
            const key = JSON.stringify([entry.folder, entry.uid]);
            return <div key={key}>
              <button className="flex w-full items-center gap-2 rounded px-1 py-2 text-left hover:bg-muted"
                aria-expanded={selected === key} onClick={() => setSelected(selected === key ? '' : key)}>
                <ChevronRight className={'size-4 shrink-0 text-muted-foreground ' + (selected === key ? 'rotate-90' : '')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{entry.subject || '(No subject)'}</span>
                  <span className="block truncate text-xs text-muted-foreground">{entry.folder}</span>
                </span>
                <span className="text-xs text-muted-foreground">{entry.date && new Date(entry.date).toLocaleDateString()}</span>
              </button>
              {selected === key && <Preview entry={entry} account={account} />}
            </div>;
          })}
      </div>
      {(offset > 0 || page.data?.more) && <div className="flex items-center justify-end gap-2 border-t pt-2">
        <Button size="sm" variant="ghost" disabled={!offset} onClick={() => go(Math.max(0, offset - 20))}><ChevronLeft />Newer</Button>
        <Button size="sm" variant="ghost" disabled={!page.data?.more} onClick={() => go(offset + 20)}>Older<ChevronRight /></Button>
      </div>}
    </DialogContent>
  </Dialog>;
}
