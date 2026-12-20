// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Account, AccountFormData } from '../../types';
import { sharing, offerRequest, sharingKey, type Offer, type SharingState } from './accountSharing';
import { accountsApi } from '../api/accounts';
import { useAccount } from '../../contexts/AccountContext';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { useToast } from '../../components/ui/use-toast';
import { Loader2 } from 'lucide-react';
import { isGoogleMail, suggestedSmtpHost, accountDraft, changedFields, discoveryDomain, microsoftSetupMessage, asSignInAccount, MICROSOFT_PROVIDER } from './accountFormFill';
import { config as dashboardConfig } from '../config';
import { BasicTab } from './accountForm/BasicTab';
import { ImapTab } from './accountForm/ImapTab';
import { SmtpTab } from './accountForm/SmtpTab';

import type { GoogleDraft } from './accountForm/googleSetup';

interface AccountFormDialogProps {
  googleDraft?: GoogleDraft | null;
  offer?: Offer | null;
  sharingState?: SharingState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: Account | null;
  onSuccess: () => void;
}

export function AccountFormDialog(props: AccountFormDialogProps) {
  // Closing the dialog discards pending timers, edits and query subscriptions.
  return props.open ? <AccountForm key={props.account?.id ?? 'new'} {...props} /> : null;
}

function AccountForm({
  open,
  onOpenChange,
  account,
  googleDraft,
  offer, sharingState,
  onSuccess,
}: AccountFormDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { accounts, refreshAccounts } = useAccount();
  const [loading, setLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<{
    success: boolean;
    message?: string;
  } | null>(null);
  const [signInNotice, setSignInNotice] = useState<string | null>(null);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [shareNew, setShareNew] = useState(false);
  const [edits, setEdits] = useState<Partial<AccountFormData>>(googleDraft ? {
    email_address: googleDraft.email, account_name: googleDraft.name, is_default: googleDraft.isDefault,
  } : offer ? { email_address: offer.entry.email } : {});
  const [activeTab, setActiveTab] = useState("basic");
  const [chooseGoogle, setChooseGoogle] = useState(!!googleDraft || offer?.entry.provider === 'google');
  const googleAttempt = useRef<AbortController | null>(null);
  useEffect(() => () => googleAttempt.current?.abort(), []);
  const [readyDomain, setReadyDomain] = useState('');
  const domain = account ? '' : discoveryDomain(edits.email_address || '');
  const ready = !!domain && domain === readyDomain;

  useEffect(() => {
    if (!domain || ready) return;
    const timer = window.setTimeout(() => setReadyDomain(domain), 700);
    return () => window.clearTimeout(timer);
  }, [domain, ready]);

  const lookup = useQuery({
    queryKey: ['account-settings', domain],
    queryFn: ({ signal }) => accountsApi.autoConfig(domain, signal),
    enabled: ready && !chooseGoogle,
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const autoConfigResult = lookup.data ?? null;
  const autoConfiguring = lookup.isFetching || (!!domain && !ready && !autoConfigResult);
  const google = account ? account.oauth_provider === 'google' : chooseGoogle || isGoogleMail(domain, autoConfigResult);
  const microsoft = !google && !account && autoConfigResult?.supports_oauth && autoConfigResult.oauth_provider === MICROSOFT_PROVIDER;
  const formData = accountDraft(account, edits, lookup.data);
  const setFormData: React.Dispatch<React.SetStateAction<AccountFormData>> = (update) => {
    const next = typeof update === 'function' ? update(formData) : update;
    const changes = changedFields(formData, next);
    setEdits(prev => ({ ...prev, ...changes }));
  };
  const changeEmail = (email: string) => {
    if (discoveryDomain(email) !== domain) { setReadyDomain(''); setChooseGoogle(false); }
    setSignInNotice(null);
    setEdits(prev => ({ ...prev, email_address: email }));
  };

  const prepareLink = async () => {
    if (!offer || account) return;
    if (formData.email_address.trim() !== offer.entry.email) throw new Error('The shared address has changed.');
    await sharing(offerRequest('begin', offer));
  };

  const finishSharing = async () => {
    if (account || (!offer && !shareNew)) return;
    try {
      await sharing(offer ? offerRequest('connect', offer) :
        {op: 'accountSharing', action: 'share', email: formData.email_address.trim(), peers: sharingState?.peers ?? []});
      await queryClient.invalidateQueries({ queryKey: sharingKey });
    } catch {
      toast({title: 'Account saved locally. Sharing was not confirmed.', description: 'Check Manage Accounts before continuing.', variant: 'destructive'});
    }
  };

  const handleGoogleOAuth = async () => {
    if (oauthLoading || googleAttempt.current) return;
    const request = new AbortController();
    const { signal } = request;
    googleAttempt.current = request;
    setOauthLoading(true);
    setSignInNotice(null);
    try {
      await prepareLink();
      const { authorization_url, state } = await accountsApi.startGoogle(
        formData.email_address.trim(), formData.account_name, formData.is_default, signal);
      if (signal.aborted) return;
      const url = new URL(authorization_url);
      if (url.origin !== 'https://accounts.google.com' || url.pathname !== '/o/oauth2/v2/auth') {
        throw new Error('Google sign-in could not start.');
      }
      signal.addEventListener('abort', () => {
        void accountsApi.finishGoogle(state, true).catch(() => {});
      }, { once: true });
      // The Mac navigation delegate opens external links in the system browser.
      const instructions = 'Finish sign-in in your browser, then return to Local Mail.';
      setSignInNotice(instructions);
      window.location.assign(url.href);
      // Only the local service waits for the callback. Never overlap requests.
      const deadline = Date.now() + 10 * 60_000;
      while (!signal.aborted) {
        const result = await accountsApi.finishGoogle(state, false, signal);
        if (signal.aborted) return;
        if (result === true) {
          googleAttempt.current = null;
          toast({ title: 'Google account connected' });
          await finishSharing();
          onSuccess();
          onOpenChange(false);
          return;
        }
        const delay = Math.max(1000, result * 1000);
        if (Date.now() + delay >= deadline) {
          throw new Error('This sign-in timed out. Please start again.');
        }
        setSignInNotice(result ? 'Local Mail is busy. Keep this window open and we’ll retry automatically.' : instructions);
        await new Promise<void>(resolve => {
          const done = () => {
            window.clearTimeout(timer);
            signal.removeEventListener('abort', done);
            resolve();
          };
          const timer = window.setTimeout(done, delay);
          signal.addEventListener('abort', done, {once: true});
        });
      }
    } catch (error) {
      if (!signal.aborted) setSignInNotice(error instanceof Error ? error.message : 'Google sign-in failed.');
    } finally {
      googleAttempt.current = null;
      if (!signal.aborted) setOauthLoading(false);
    }
  };

  const handleMicrosoftOAuth = async () => {
    try {
      setOauthLoading(true);
      // Not set up is not an error: say where to set it up, and save nothing.
      const { microsoft } = await accountsApi.getOAuthStatus();
      if (!microsoft) {
        setSignInNotice(microsoftSetupMessage(dashboardConfig.dashboard.microsoftSetupHint));
        setOauthLoading(false);
        return;
      }
      setSignInNotice(null);
      // Asked for first: it fails when the server has no Microsoft sign-in set up, and
      // then nothing should be saved.
      const email = account?.email_address || formData.email_address;
      const { authorization_url } = await accountsApi.getMicrosoftAuthUrl(email);
      // A new account is saved before leaving for Microsoft, without a password: the
      // sign-in gives it its tokens. One left from an unfinished sign-in is reused.
      if (!account && !accounts.some((a) => a.email_address === email)) {
        await prepareLink();
        await accountsApi.createAccount(asSignInAccount(formData, MICROSOFT_PROVIDER));
        // The record exists before the redirect. Bind incoming listings to this
        // exact generation. Publish our own address only after successful OAuth.
        if (offer) await finishSharing();
        else if (shareNew) sessionStorage.setItem('sharing-after-microsoft', JSON.stringify({
          email, at: Date.now(), peers: sharingState?.peers,
        }));
      }
      window.location.href = authorization_url;
    } catch (error) {
      toast({
        title: 'OAuth Error',
        description: error instanceof Error ? error.message : 'Failed to initiate Microsoft sign-in',
        variant: 'destructive',
      });
      setOauthLoading(false);
    }
  };


  const handleValidate = async () => {
    if (!account?.id) return;

    try {
      setValidating(true);
      const result = await accountsApi.validateConnection(account.id);
      setValidationResult(result);

      if (result.success) {
        // Invalidate folders query to refetch and show newly created folders (like Outbox)
        queryClient.invalidateQueries({ queryKey: ['folders', account.id] });
        queryClient.invalidateQueries({ queryKey: ['cached-folders', account.id] });
        // Refresh accounts to update connection status indicators across the UI
        await refreshAccounts();

        toast({
          title: 'Connection Successful',
          description: 'Account credentials are valid',
        });
      } else {
        toast({
          title: 'Connection Failed',
          description: result.message || 'Please check your credentials',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Validation failed:', error);
      setValidationResult({
        success: false,
        message: 'Validation failed',
      });
    } finally {
      setValidating(false);
    }
  };

  // Extract save logic into a separate function
  const saveAccount = async () => {
    // An account without an SMTP server cannot send: never save one silently.
    if (!(formData.smtp_host || '').trim()) {
      const suggestion = suggestedSmtpHost(formData.imap_host);
      toast({
        title: 'SMTP server is empty',
        description: suggestion
          ? `Set it on the SMTP tab (for example ${suggestion}), then save again.`
          : 'Set it on the SMTP tab, then save again.',
        variant: 'destructive',
      });
      return;
    }
    try {
      setLoading(true);

      if (account) {
        // Update existing account
        await accountsApi.updateAccount(account.id, formData);
        toast({
          title: 'Success',
          description: 'Account updated successfully',
        });
      } else {
        // Create new account
        await prepareLink();
        await accountsApi.createAccount(formData);
        await finishSharing();
        toast({
          title: 'Success',
          description: 'Account created successfully',
        });
      }

      onSuccess();
      onOpenChange(false);
    } catch (error) {
      console.error('Failed to save account:', error);
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to save account',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || oauthLoading || microsoft || (google && !account) || autoConfiguring) return;

    // Check basic required fields
    // Password is only required when creating a new account, not when editing
    const missing = [
      !formData.account_name && 'Account Name',
      !formData.email_address && 'Email Address',
      !formData.imap_pass && !account && 'Password',
    ].filter(Boolean);
    if (missing.length > 0) {
      toast({
        title: 'Required Fields Missing',
        description: `Please fill in on the Basic tab: ${missing.join(', ')}`,
        variant: 'destructive',
      });
      return;
    }

    if (!formData.imap_host.trim()) {
      toast({
        title: 'IMAP server is empty',
        description: 'Enter your incoming mail server on the IMAP tab.',
        variant: 'destructive',
      });
      return;
    }

    // Proceed with saving the account
    await saveAccount();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{account ? 'Edit Account' : 'Add Email Account'}</DialogTitle>
          <DialogDescription>
            {account
              ? 'Update your email account settings'
              : 'Configure your email account to start receiving messages'}
          </DialogDescription>
        </DialogHeader>

        {!account && offer && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">Shared by {offer.peer.name}. Sign in with your own access. If sharing stops, this connection pauses and cached mail stays here.</p>
        )}
        {!account && !offer && !!sharingState?.peers.length && (
          <label className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
            <input type="checkbox" className="mt-1" checked={shareNew} disabled={loading || oauthLoading}
              onChange={event => setShareNew(event.target.checked)} />
            <span>Shared on this Mac
              <span className="block text-xs text-muted-foreground">Show the address and provider to {sharingState.peers.join(', ')}. They sign in separately. Leave unchecked for personal mail.</span>
            </span>
          </label>
        )}
        <form onSubmit={handleSubmit}>
          <Tabs value={google ? 'basic' : activeTab} onValueChange={setActiveTab} className="w-full">
            {!google && <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="basic">Basic</TabsTrigger>
              <TabsTrigger value="imap">IMAP</TabsTrigger>
              <TabsTrigger value="smtp">SMTP</TabsTrigger>
            </TabsList>}

            <BasicTab fixedAddress={!!offer}
              account={account} formData={formData} setFormData={setFormData}
              changeEmail={changeEmail} onEmailBlur={() => setReadyDomain(domain)}
              autoConfigResult={autoConfigResult} autoConfiguring={autoConfiguring}
              google={google} handleGoogleOAuth={handleGoogleOAuth}
              canChooseGoogle={!account && !!domain && !microsoft && !google}
              chooseGoogle={() => { setChooseGoogle(true); setSignInNotice(null); }}
              microsoft={!!microsoft} lookupFailed={lookup.isError} retryLookup={() => void lookup.refetch()}
              handleMicrosoftOAuth={handleMicrosoftOAuth} oauthLoading={oauthLoading}
              signInNotice={signInNotice} handleValidate={handleValidate}
              validating={validating} validationResult={validationResult}
            />

            <ImapTab account={account} formData={formData} setFormData={setFormData} />

            <SmtpTab account={account} formData={formData} setFormData={setFormData} />
          </Tabs>

          <DialogFooter className="mt-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            {!microsoft && (!google || account) && <Button type="submit" disabled={loading || autoConfiguring || oauthLoading}>
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save Account'
              )}
            </Button>}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
