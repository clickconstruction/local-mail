// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// https://mozilla.org/MPL/2.0/

import { useEffect, useRef } from 'react';
import { isTyping } from '../../utils/isTyping';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { FolderLayout } from '../dashboard/dashboardLayout';

export interface FolderControl {
  layout: FolderLayout;
  choose: (layout: FolderLayout) => void;
}

export function FolderLayoutButton({ layout, choose }: FolderControl) {
  const button = useRef<HTMLButtonElement>(null);
  const expanded = layout === 'sidebar';
  const Icon = expanded ? PanelLeftClose : PanelLeftOpen;
  const label = expanded ? 'Move folders to header' : 'Move folders to sidebar';

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !event.metaKey || event.shiftKey || event.altKey ||
          event.key.toLowerCase() !== 's' || event.defaultPrevented || event.isComposing ||
          isTyping(event.target) || !button.current?.getClientRects().length ||
          document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-dragging="true"]')) return;
      event.preventDefault();
      if (event.repeat) return;
      // Keep keyboard focus reachable if the focused folder or divider disappears.
      const active = document.activeElement;
      if (active?.closest('#mail-folders') || active?.previousElementSibling?.id === 'mail-folders') {
        button.current.focus({ preventScroll: true });
      }
      button.current.click();
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  return (
    <button ref={button} type="button" title={`${label} (⌃⌘S)`} aria-keyshortcuts="Control+Meta+S"
      aria-label={label} aria-expanded={expanded} aria-controls="mail-folders"
      className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      onClick={() => choose(expanded ? 'header' : 'sidebar')}>
      <Icon size={17} aria-hidden />
    </button>
  );
}
