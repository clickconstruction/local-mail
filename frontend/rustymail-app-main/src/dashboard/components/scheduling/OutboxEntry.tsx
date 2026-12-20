// SPDX-License-Identifier: MPL-2.0
import { SendHorizontal, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOutbox } from './outbox';

export function OutboxEntry({ compact = false }: { compact?: boolean }) {
  const { count, attention, open } = useOutbox();
  if (!count && (!compact || !attention)) return null;
  const Icon = attention ? TriangleAlert : SendHorizontal;
  const label = count ? 'Outbox (' + count + ')' : 'Check Outbox';
  const title = attention ? label + ' · Needs attention' : label;
  return compact ?
    <Button type="button" size="sm" variant="ghost" className={'relative size-8 p-0 ' + (attention ? 'text-amber-500' : 'text-primary')}
      aria-label={label} title={title} onClick={open}>
      <Icon />
      {!!count && <span className="absolute right-0 top-0 rounded-full bg-primary px-1 text-[10px] leading-3 text-primary-foreground">{count}</span>}
    </Button> :
    <button type="button" aria-label={label} title={title} onClick={open}
      className="flex w-full items-center gap-1 py-0.5 pl-1.5 pr-2 text-left hover:bg-muted/50">
      <Icon aria-hidden className={'size-3.5 shrink-0 [@container(max-width:93px)]:hidden ' +
        (attention ? 'text-amber-500' : 'text-primary')} />
      <span className="truncate">Outbox</span>
      <span className={'ml-auto text-[11px] font-medium tabular-nums ' + (attention ? 'text-amber-500' : 'text-primary')}>{count}</span>
    </button>;
}
