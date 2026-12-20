// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { useState } from 'react';
import { CalendarClock, Clock3, Sunrise, CalendarDays, Check } from 'lucide-react';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { localInput, presets, displayTime, validateTime } from './times';

export const availability = 'Local delivery needs this Mac awake and online with Local Mail running. Choose a time to see server options.';

export default function SendLater({ value, choose, disabled, editing }: {
  value: string; choose: (at: string) => void; disabled: boolean; editing: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const [now, setNow] = useState(new Date());
  const error = validateTime(custom);
  function select(at: string) {
    choose(at);
    setOpen(false);
  }
  return <Popover modal open={open} onOpenChange={next => {
    if (next) {
      setNow(new Date());
      setCustom(value || presets(new Date())[1].at);
    }
    setOpen(next);
  }}>
    <PopoverTrigger asChild>
      <Button type="button" variant={value ? 'secondary' : 'outline'} disabled={disabled}>
        <CalendarClock />{value ? 'Change time' : 'Send later'}
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" side="top" collisionPadding={12} aria-label="Send later"
      className="w-[min(21rem,90vw)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto p-3 text-sm">
      <h3 className="px-2 pb-2 font-semibold">Send later</h3>
      {presets(now).map(({ label, at }, index) => {
        const Icon = [Clock3, Sunrise, CalendarDays][index];
        const date = new Date(at);
        return <button key={at} type="button" onClick={() => select(at)}
          title={displayTime(at)} className="flex w-full items-center gap-2 rounded-md p-2 hover:bg-muted focus-visible:bg-muted">
          <Icon className="size-4 text-muted-foreground" />{label}
          <span className="ml-auto text-xs text-muted-foreground">{date.toLocaleTimeString(undefined, {hour:'numeric', minute:'2-digit'})}</span>
        </button>;
      })}
      <div className="mt-2 space-y-2 border-t px-2 pt-3">
        <label htmlFor="send-time" className="block text-xs font-medium">Custom time · {Intl.DateTimeFormat().resolvedOptions().timeZone}</label>
        <Input className="dark:[color-scheme:dark]" type="datetime-local" id="send-time" min={localInput(now)} value={custom}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!error) select(custom); } }}
          onChange={e => setCustom(e.target.value)} />
        {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        <Button type="button" size="sm" className="w-full" disabled={!!error} onClick={() => select(custom)}>
          <Check />Use this time
        </Button>
        {value && !editing && <Button type="button" variant="ghost" size="sm" onClick={() => select('')}>Remove schedule</Button>}
        <p className="text-xs leading-relaxed text-muted-foreground">{availability}</p>
      </div>
    </PopoverContent>
  </Popover>;
}
