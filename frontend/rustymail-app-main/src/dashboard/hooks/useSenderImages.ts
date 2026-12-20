// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// https://mozilla.org/MPL/2.0/

import { useState, useSyncExternalStore } from 'react';
import { useToast } from '../../hooks/use-toast';
import { imageSender, imagesAllowed, rememberImages } from '../utils/senderImages';

const changed = 'localMail:senderImages';

function subscribe(refresh: () => void) {
  window.addEventListener(changed, refresh);
  window.addEventListener('storage', refresh);
  return () => {
    window.removeEventListener(changed, refresh);
    window.removeEventListener('storage', refresh);
  };
}

export function useSenderImages(from: string | null | undefined) {
  const { toast } = useToast();
  const sender = imageSender(from);
  // MessageReader remounts for each selection. Unknown senders only get a one-time view.
  const [once, setOnce] = useState(false);
  const allowed = useSyncExternalStore(subscribe, () => sender ? imagesAllowed(sender) : false);
  const visible = sender ? allowed : once;

  const toggle = () => {
    if (!sender) {
      setOnce(!once);
      return;
    }
    if (!rememberImages(sender, !visible)) {
      toast({ title: 'Image preference couldn’t be saved', description: 'This change lasts until you reload Local Mail.' });
    }
    // The browser sends storage events only to other windows.
    window.dispatchEvent(new Event(changed));
  };

  return { visible, toggle, sender };
}
