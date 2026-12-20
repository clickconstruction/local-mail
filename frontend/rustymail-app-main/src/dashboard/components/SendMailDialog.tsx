// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { useState, useEffect, useRef } from 'react';
import { emailsApi, SendEmailRequest } from '../api/emails';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { useToast } from '../../components/ui/use-toast';
import { useQueryClient } from '@tanstack/react-query';
import { DeliveryServer } from './scheduling/DeliveryServer';
import { names, type Connection } from './scheduling/server';
import { KeepAwakeButton } from './scheduling/KeepAwakeButton';
import { scheduleEmail, scheduleKey, type ScheduledMessage } from './scheduling/api';
import { displayTime, localInput, validateTime } from './scheduling/times';
import SendLater from './scheduling/SendLater';
import { CalendarClock, Loader2, Send, Sparkles } from 'lucide-react';

interface SendMailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountEmail?: string;
  onSuccess?: () => void;
  mode?: 'compose' | 'reply' | 'forward';
  initialReply?: string;
  replyAll?: { to: string[]; cc: string[] };
  originalEmail?: {
    subject: string | null;
    from_address: string | null;
    from_name: string | null;
    to_addresses: string[];
    body_text: string | null;
  };
  // Context needed for AI draft functionality
  emailContext?: {
    uid: number;
    folder: string;
  };
  // Who a forward goes to, when that is already known.
  forwardTo?: string;
  composeTo?: string;
  scheduled?: ScheduledMessage;
}

export function SendMailDialog({
  open,
  onOpenChange,
  accountEmail,
  onSuccess,
  mode = 'compose',
  replyAll,
  initialReply,
  originalEmail,
  emailContext,
  forwardTo,
  composeTo,
  scheduled,
}: SendMailDialogProps) {
  const { toast } = useToast();
  const client = useQueryClient();
  const [server, setServer] = useState<Connection>();
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [keepAwake, setKeepAwake] = useState(false);
  const [when, setWhen] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const requestId = useRef('');
  const submitting = useRef(false);
  const [sending, setSending] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [aiInstructions, setAiInstructions] = useState('');
  const [loadingInstructions, setLoadingInstructions] = useState(false);

  const [formData, setFormData] = useState<SendEmailRequest>({
    to: [],
    cc: [],
    bcc: [],
    subject: '',
    body: '',
    body_html: undefined,
  });

  const [toInput, setToInput] = useState('');
  const [ccInput, setCcInput] = useState('');
  const [bccInput, setBccInput] = useState('');

  // Prefill the form each time the dialog opens, from the mode and the
  // original email. React recommends adjusting state during render for this
  // instead of in an effect.
  const fetchesReplyInstructions = !initialReply && mode === 'reply' && !!originalEmail && !!emailContext;
  const [openSeen, setOpenSeen] = useState(false);
  if (openSeen !== open) {
    setOpenSeen(open);
    if (open) {
      setUnconfirmed(false);
      setServer(scheduled?.server);
      setKeepAwake(!!scheduled?.keep_awake);
      setWhen(scheduled ? localInput(new Date(scheduled.at)) : '');
      setScheduleError('');
      setCcInput('');
      setBccInput('');
      if (scheduled) {
        setToInput(scheduled.message.to.join(', '));
        setCcInput(scheduled.message.cc?.join(', ') ?? '');
        setBccInput(scheduled.message.bcc?.join(', ') ?? '');
        setFormData(scheduled.message);
      } else if (originalEmail) {
        if (mode === 'reply') {
          setToInput(replyAll ? replyAll.to.join(', ') : originalEmail.from_address || '');
          setCcInput(replyAll?.cc.join(', ') ?? '');
          // Prefix subject with Re: if not already present
          const subject = originalEmail.subject || '';
          const newSubject = subject.toLowerCase().startsWith('re:') ? subject : `Re: ${subject}`;
          setFormData(prev => ({
            ...prev,
            subject: newSubject,
            body: `${initialReply || ''}\n\n-------- Original Message --------\nFrom: ${originalEmail.from_name || originalEmail.from_address || 'Unknown'}\nSubject: ${originalEmail.subject || '(No subject)'}\n\n${originalEmail.body_text || ''}`
          }));
        } else if (mode === 'forward') {
          // Forward: TO is empty unless the recipient is already known; prefix subject with Fwd:
          setToInput(forwardTo ?? '');
          const subject = originalEmail.subject || '';
          const newSubject = subject.toLowerCase().startsWith('fwd:') || subject.toLowerCase().startsWith('fw:')
            ? subject
            : `Fwd: ${subject}`;
          setFormData(prev => ({
            ...prev,
            subject: newSubject,
            body: `\n\n-------- Forwarded Message --------\nFrom: ${originalEmail.from_name || originalEmail.from_address || 'Unknown'}\nTo: ${originalEmail.to_addresses.join(', ')}\nSubject: ${originalEmail.subject || '(No subject)'}\n\n${originalEmail.body_text || ''}`
          }));
        }
      } else if (mode === 'compose') {
        // Reset form for new compose
        setToInput(composeTo ?? '');
        setAiInstructions('');
        setFormData({
          to: [],
          cc: [],
          bcc: [],
          subject: '',
          body: '',
          body_html: undefined,
        });
      }
      if (fetchesReplyInstructions) {
        setLoadingInstructions(true);
        setAiInstructions('');
      }
    } else {
      setAiInstructions('');
    }
  }

  // Track if we've already fetched instructions for this dialog session
  const hasFetchedInstructions = useRef(false);

  // Fetch AI-generated instructions when the dialog opens in reply mode (once
  // per open). State changes only in the promise callbacks.
  useEffect(() => {
    if (open && fetchesReplyInstructions && originalEmail && !hasFetchedInstructions.current) {
      hasFetchedInstructions.current = true;
      emailsApi
        .suggestReplyInstructions({
          subject: originalEmail.subject || '',
          from: originalEmail.from_name || originalEmail.from_address || 'Unknown',
          body_preview: originalEmail.body_text || '',
        })
        .then((result) => {
          if (result.success && result.instruction) {
            // Strip any provider/model prefix like "[Provider: xxx, Model: xxx]"
            setAiInstructions(result.instruction.replace(/^\[Provider:.*?\]\s*/i, ''));
          } else {
            setAiInstructions('Write a professional reply');
          }
        })
        .catch(() => setAiInstructions('Write a professional reply'))
        .finally(() => setLoadingInstructions(false));
    } else if (!open) {
      hasFetchedInstructions.current = false;
      requestId.current = ''; // Reset for next open
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  // Handle AI draft for reply
  const handleAiDraft = async () => {
    if (!emailContext || !accountEmail) {
      toast({
        title: 'Cannot Draft',
        description: 'Email context is required for AI drafting',
        variant: 'destructive',
      });
      return;
    }

    setDrafting(true);
    try {
      toast({
        title: 'Drafting Reply',
        description: 'AI is generating a reply...',
      });

      console.log('[SendMailDialog] Drafting reply with:', {
        email_uid: emailContext.uid,
        folder: emailContext.folder,
        account_id: accountEmail,
        instructions: aiInstructions || undefined,
      });

      const response = await emailsApi.draftReply({
        email_uid: emailContext.uid,
        folder: emailContext.folder,
        account_id: accountEmail,
        instructions: aiInstructions || undefined,
      });

      console.log('[SendMailDialog] Draft response:', response);

      if (response.success && response.data?.draft) {
        // Update the body with the AI draft, keeping the original message quote
        const originalQuote = formData.body;
        const newBody = response.data.draft + '\n\n' + originalQuote;
        console.log('[SendMailDialog] Draft text:', response.data.draft);
        console.log('[SendMailDialog] Original quote:', originalQuote);
        console.log('[SendMailDialog] New body will be:', newBody);

        setFormData(prev => {
          console.log('[SendMailDialog] Previous formData:', prev);
          const updated = {
            ...prev,
            body: newBody,
          };
          console.log('[SendMailDialog] Updated formData:', updated);
          return updated;
        });

        toast({
          title: 'Draft Ready',
          description: 'AI has drafted a reply for you',
        });
      } else {
        // Log full response for debugging
        console.error('[SendMailDialog] Draft failed, full response:', JSON.stringify(response, null, 2));
        throw new Error(response.error || `Failed to generate draft: ${JSON.stringify(response)}`);
      }
    } catch (error) {
      console.error('AI draft failed:', error);
      toast({
        title: 'Draft Failed',
        description: error instanceof Error ? error.message : 'Failed to generate AI draft',
        variant: 'destructive',
      });
    } finally {
      setDrafting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submitting.current || drafting) return;
    if (when || scheduled) {
      const problem = validateTime(when);
      if (problem) {
        setScheduleError(problem);
        return;
      }
    }

    // Validate account email is present
    if (!accountEmail) {
      toast({
        title: 'No Account Selected',
        description: 'Please select an email account before sending',
        variant: 'destructive',
      });
      return;
    }

    // Parse comma-separated email lists
    const toEmails = toInput
      .split(',')
      .map((email) => email.trim())
      .filter((email) => email);
    const ccEmails = ccInput
      .split(',')
      .map((email) => email.trim())
      .filter((email) => email);
    const bccEmails = bccInput
      .split(',')
      .map((email) => email.trim())
      .filter((email) => email);

    if (toEmails.length === 0) {
      toast({
        title: 'Required Fields Missing',
        description: 'Please enter at least one recipient',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.subject || !formData.body) {
      toast({
        title: 'Required Fields Missing',
        description: 'Please fill in subject and message',
        variant: 'destructive',
      });
      return;
    }

    try {
      submitting.current = true;
      setSending(true);

      const request: SendEmailRequest = {
        to: toEmails,
        cc: ccEmails.length > 0 ? ccEmails : undefined,
        bcc: bccEmails.length > 0 ? bccEmails : undefined,
        subject: formData.subject,
        body: formData.body,
        body_html: formData.body_html,
      };

      if (when) {
        requestId.current ||= crypto.randomUUID();
        setScheduleError('');
        const active = await scheduleEmail(accountEmail, { ...scheduled?.message, ...request }, when, requestId.current, keepAwake, scheduled?.id, server);
        requestId.current = '';
        toast({ title: scheduled ? 'Schedule updated' : 'Email scheduled', description: keepAwake && !active
          ? 'Sleep prevention is unavailable. Keep your Mac awake for delivery.'
          : displayTime(when) + ' · Review in Outbox.' });
        onOpenChange(false);
        return;
      }

      const result = await emailsApi.sendEmail(request, accountEmail);
      if (!result.success) throw new Error(result.message);
      toast({ title: 'Message queued', description: 'Waiting for your mail provider to accept it.' });
      if (result.queue_id != null) {
        void emailsApi.waitForSubmission(result.queue_id, accountEmail).then(status => {
          void client.invalidateQueries({ queryKey: scheduleKey(accountEmail) });
          if (status === 'sent') {
            toast({ title: 'Message sent', description: 'Your mail provider accepted the message.' });
          } else if (status === 'failed') {
            toast({
              title: 'Couldn’t send message',
              description: 'Check the account connection and your Sent folder before trying again.',
              variant: 'destructive',
            });
          } else {
            toast({ title: 'Sending still unconfirmed', description: 'Check Sent before trying again.' });
          }
        });
      }

      // Reset form
      setFormData({
        to: [],
        cc: [],
        bcc: [],
        subject: '',
        body: '',
        body_html: undefined,
      });
      setToInput('');
      setCcInput('');
      setBccInput('');

      if (onSuccess) {
        onSuccess();
      }
      onOpenChange(false);
    } catch (error: unknown) {
      if (when) {
        setUnconfirmed(!!server);
        setScheduleError(error instanceof Error && error.message.startsWith('Check the time') ? error.message :
          'Couldn’t confirm this schedule. Check Outbox before trying again.');
        return;
      }
      console.error('Failed to send email:', error);
      toast({
        title: 'Error',
        description: error instanceof Error && error.name === 'AbortError'
          ? 'Couldn’t confirm whether the message was queued. Check Sent before trying again.'
          : error instanceof Error ? error.message : 'Failed to queue message',
        variant: 'destructive',
      });
    } finally {
      void client.invalidateQueries({ queryKey: scheduleKey(accountEmail) });
      submitting.current = false;
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!sending) onOpenChange(next); }}>
      <DialogContent className="flex max-w-2xl max-h-[92vh] flex-col gap-3 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{scheduled ? 'Edit scheduled email' : mode === 'reply' ? (replyAll ? 'Reply All' : 'Reply to Sender') : 'Compose Email'}</DialogTitle>
          <DialogDescription>
            {accountEmail ? (
              <>
                From: <span className="font-semibold">{accountEmail}</span>
              </>
            ) : (
              'Send a new email message'
            )}
          </DialogDescription>
        </DialogHeader>

        <form className="flex min-h-0 flex-col" onSubmit={handleSubmit}>
          <div className="min-h-0 space-y-3 overflow-y-auto p-1">
            <div className="space-y-2">
              <Label htmlFor="to">To *</Label>
              <Input
                id="to"
                type="email"
                multiple
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
                placeholder="recipient@example.com, another@example.com"
                required
              />
              <p className="text-xs text-muted-foreground">
                Separate multiple email addresses with commas
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="cc">CC</Label>
                <Input
                  id="cc"
                  type="email"
                  multiple
                  value={ccInput}
                  onChange={(e) => setCcInput(e.target.value)}
                  placeholder="cc@example.com"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="bcc">BCC</Label>
                <Input
                  id="bcc"
                  type="email"
                  multiple
                  value={bccInput}
                  onChange={(e) => setBccInput(e.target.value)}
                  placeholder="bcc@example.com"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="subject">Subject *</Label>
              <Input
                id="subject"
                value={formData.subject}
                onChange={(e) =>
                  setFormData({ ...formData, subject: e.target.value })
                }
                placeholder="Email subject"
                required
              />
            </div>

            {mode === 'reply' && emailContext && (
              <div className="space-y-2">
                <Label htmlFor="aiInstructions" className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" />
                  AI Instructions
                  {loadingInstructions && (
                    <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                  )}
                </Label>
                <Input
                  id="aiInstructions"
                  value={aiInstructions}
                  onChange={(e) => setAiInstructions(e.target.value)}
                  placeholder={loadingInstructions ? 'Generating suggestion...' : 'e.g., Politely decline, Accept and ask about timeline...'}
                  disabled={loadingInstructions}
                />
                <p className="text-xs text-muted-foreground">
                  Edit these instructions to customize how the AI drafts your reply
                </p>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="body">Message *</Label>
              <Textarea
                id="body"
                value={formData.body}
                onChange={(e) =>
                  setFormData({ ...formData, body: e.target.value })
                }
                placeholder="Enter your message"
                rows={8}
                required
              />
            </div>
          </div>

          {when && <div className="mt-3 space-y-1 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <p className="flex items-center gap-2 font-medium text-primary"><CalendarClock className="size-4" />{displayTime(when)}</p>
              <div className="flex flex-wrap items-center">
                {!scheduled && accountEmail && <DeliveryServer account={accountEmail} disabled={sending || drafting || unconfirmed}
                  chosen={server} choose={next => {setServer(next);setKeepAwake(false);}} />}
                {!server && <KeepAwakeButton enabled={keepAwake} disabled={sending || drafting} onChange={setKeepAwake} />}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{server
              ? names[server.kind] + ' will receive this email and send it even when your Mac is asleep.'
              : keepAwake
              ? 'Prevents idle sleep until sent. Keep Local Mail running, the lid open and power connected.'
              : 'Leave Local Mail running on this Mac. Late messages queue when it resumes.'}</p>
            {scheduled && <p className="text-xs text-muted-foreground">The original send time remains active until you save changes.</p>}
          </div>}
          {scheduleError && <p role="alert" className="mt-2 text-sm text-destructive">{scheduleError}</p>}
          <DialogFooter className="mt-3 flex-row flex-wrap justify-end gap-2 sm:space-x-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={sending || drafting}
            >
              Cancel
            </Button>
            {mode === 'reply' && emailContext && (
              <Button
                type="button"
                variant="secondary"
                onClick={handleAiDraft}
                disabled={sending || drafting}
              >
                {drafting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Drafting...
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 h-4 w-4" />
                    Draft with AI
                  </>
                )}
              </Button>
            )}
            <SendLater value={when} choose={at => { setWhen(at); if (!at) { setKeepAwake(false); setServer(undefined); } setScheduleError(''); }}
              editing={!!scheduled || unconfirmed} disabled={sending || drafting} />
            <Button type="submit" disabled={sending || drafting}>
              {sending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {when ? 'Scheduling…' : 'Queueing message…'}
                </>
              ) : (
                <>
                  {when ? <CalendarClock /> : <Send />}
                  {when ? (scheduled ? 'Save changes' : 'Schedule send') : 'Send Email'}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
