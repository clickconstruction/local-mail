// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// https://mozilla.org/MPL/2.0/

import { useState } from 'react';
import { toast } from '@/hooks/use-toast';
import { useCachedFolders } from './useCachedFolders';
import { trashChoices, trashKey, trashOverride } from './mailFolders';

export function TrashSetting({ account }: { account: string }) {
  const { data, isError } = useCachedFolders(account);
  const [value, setValue] = useState(() => {
    try { return trashOverride(account); } catch { return null; }
  });
  const choices = trashChoices(data?.folders ?? []);
  function choose(path: string) {
    try {
      if (path) localStorage.setItem(trashKey(account), path);
      else localStorage.removeItem(trashKey(account));
      setValue(path);
    } catch {
      toast({ title: 'Couldn’t save the Trash folder', variant: 'destructive' });
    }
  }
  return (
    <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground" onClick={e => e.stopPropagation()}>
      Trash folder
      <select className="max-w-44 truncate rounded bg-background py-1 text-foreground"
        aria-label={'Trash folder for ' + account} disabled={!data || value === null}
        value={value ?? ''} onChange={e => choose(e.target.value)}>
        <option value="">{isError || value === null ? 'Unavailable' : 'Automatic'}</option>
        {value && !choices.includes(value) && <option value={value} disabled>{value} (missing)</option>}
        {choices.map(name => <option key={name} value={name}>{name}</option>)}
      </select>
    </label>
  );
}
