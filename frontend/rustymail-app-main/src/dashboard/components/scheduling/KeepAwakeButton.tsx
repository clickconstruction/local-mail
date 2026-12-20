// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { Coffee } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function KeepAwakeButton({ enabled, disabled, onChange }: {
  enabled: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  if (!navigator.platform.startsWith('Mac')) return null;
  return <Button type="button" variant="ghost" size="sm" disabled={disabled}
    aria-pressed={enabled} aria-label="Keep Mac awake"
    title="Prevent idle sleep until this email sends. Keep Local Mail running and the lid open."
    onClick={() => onChange(!enabled)}
    className="gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary">
    <Coffee className="size-3.5" />Keep Mac awake
    <span aria-hidden="true" className={'flex h-3.5 w-6 items-center rounded-full p-0.5 ' +
      (enabled ? 'bg-primary' : 'bg-muted-foreground/50')}>
      <span className={'size-2.5 rounded-full bg-white shadow-sm motion-safe:transition-transform ' +
        (enabled ? 'translate-x-2.5' : '')} />
    </span>
  </Button>;
}
