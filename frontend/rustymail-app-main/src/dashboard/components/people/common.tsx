// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '../../../components/ui/button';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState('');
  return <Button variant="ghost" size="sm" onClick={async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Copied');
    } catch {
      setStatus('Select and copy manually');
    }
  }}>
    {status === 'Copied' ? <Check /> : <Copy />}<span aria-live="polite">{status || label}</span>
  </Button>;
}
