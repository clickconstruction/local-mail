// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. https://mozilla.org/MPL/2.0/
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Share2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useAccount } from '@/contexts/AccountContext';
import { sharing, offerRequest, sharingKey, type Offer, type SharingState } from './accountSharing';

export function SharingButton({ email, state }: {email: string; state: SharingState}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const client = useQueryClient();
  const listing = state.shared.find(item => item.email === email);
  const linked = state.linked.find(item => item.entry.email === email);
  if (linked) return <span className="text-xs text-muted-foreground">From {linked.peer.name}</span>;
  // Freeze which change the person is confirming even as other logins update.
  const change = async () => {
    setBusy(true);
    try {
      await sharing(listing ? {op: 'accountSharing', action: 'withdraw', id: listing.id}
        : {op: 'accountSharing', action: 'share', email, peers: state.peers});
      await client.invalidateQueries({queryKey: sharingKey});
      setOpen(false);
    } catch {
      toast({title:'Couldn’t update sharing', description:'Check Settings → Sharing and try again.', variant:'destructive'});
    } finally { setBusy(false); }
  };
  return <>
    <Button variant="ghost" size="sm" className={listing ? 'text-primary' : 'text-muted-foreground'}
      aria-label={(listing ? 'Manage sharing for ' : 'Share ') + email}
      onClick={e => { e.stopPropagation(); setOpen(true); }}>
      <Share2 size={15}/>{listing ? 'Shared' : 'Share'}
    </Button>
    <AlertDialog open={open} onOpenChange={next => { if (!busy) setOpen(next); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{listing ? 'Stop sharing this account?' : 'Share this address on this Mac?'}</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            {listing ? 'This removes ' + email + ' from the shared list. Linked logins pause on their next check. Your account and independent sign-ins stay connected.'
              : state.peers.join(', ') + ' will see ' + email + ' and its provider. Each person must sign in separately. Mail and passwords stay private.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void change(); }}>
            {listing ? 'Stop sharing' : 'Share on this Mac'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}

export function SharedAccounts({ state, connect }: { state: SharingState; connect: (offer: Offer) => void }) {
  const { accounts } = useAccount();
  const client = useQueryClient();
  const { toast } = useToast();
  const [resuming, setResuming] = useState(false);
  const incoming = state.incoming.flatMap(offer => {
    const account = accounts.find(a => a.email_address.toLowerCase() === offer.entry.email.toLowerCase());
    if (!account) return [{offer, paused: false}];
    const paused = !account.is_active && state.paused?.some(previous =>
      previous.peer.uid === offer.peer.uid && previous.peer.name === offer.peer.name &&
      previous.entry.email === offer.entry.email && previous.entry.provider === offer.entry.provider);
    return paused ? [{offer, paused: true}] : [];
  });
  const resume = async (offer: Offer) => {
    setResuming(true);
    try {
      await sharing(offerRequest('resume', offer));
      await client.invalidateQueries({queryKey: sharingKey});
    } catch {
      toast({title:'Couldn’t resume sharing', description:'Check the listing and your saved account.', variant:'destructive'});
    } finally { setResuming(false); }
  };
  return <>
    {state.problem && <p role="alert" className="mb-2 text-sm text-destructive">{state.problem}</p>}
    {!!incoming.length && <section className="mb-3 rounded-lg border bg-card px-4 py-2" aria-label="Shared on this Mac">
      <h3 className="flex items-center gap-2 py-1 text-sm font-medium"><Users size={15}/>Shared on this Mac</h3>
      {incoming.map(({offer, paused}) => <div className="flex items-center justify-between gap-3 border-t py-2" key={offer.peer.uid + offer.entry.id}>
        <div className="min-w-0"><div className="truncate text-sm">{offer.entry.email}</div>
          <div className="text-xs text-muted-foreground">From {offer.peer.name} · {offer.entry.provider === 'imap' ? 'IMAP' : offer.entry.provider === 'google' ? 'Google' : 'Microsoft'}</div>
        </div>
        {paused ? <Button size="sm" variant="outline" disabled={resuming} onClick={() => void resume(offer)}>Resume sync</Button>
          : <Button size="sm" variant="outline" onClick={() => connect(offer)}>Connect</Button>}
      </div>)}
    </section>}
  </>;
}
