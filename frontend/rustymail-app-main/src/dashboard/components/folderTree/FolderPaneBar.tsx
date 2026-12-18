// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The bar on the folder pane's right edge. Drag it to set the pane's width, or
// far left to close the pane. Its handle, a double-click, or Enter closes and
// opens the pane; the arrow keys move the bar.

import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { KEY_STEP, draggedFolderPane, toggledFolderPane, type FolderPane } from './folderPane';

interface FolderPaneBarProps {
  pane: FolderPane;
  change: (next: (current: FolderPane) => FolderPane) => void;
  /** The pane's element, to read its width on screen when a drag begins. */
  paneElement: HTMLElement | null;
}

const FolderPaneBar: React.FC<FolderPaneBarProps> = ({ pane, change, paneElement }) => {
  const drag = useRef<{ pointerId: number; startX: number; startWidth: number; pane: FolderPane } | null>(null);
  const [dragging, setDragging] = useState(false);
  const widthOnScreen = () => (pane.open ? paneElement?.getBoundingClientRect().width ?? 0 : 0);

  const begin = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: widthOnScreen(), pane };
    setDragging(true);
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const started = drag.current;
    if (!started || started.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - started.startX;
    // A press that never moves is not a drag: it must not pin the width.
    if (deltaX === 0) return;
    // From the pane as the drag found it: closing it keeps the width it started with.
    change(() => draggedFolderPane(started.pane, started.startWidth, deltaX));
  };
  const end = (event: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  };
  const toggle = () => change(toggledFolderPane);
  const onKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggle();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const step = event.key === 'ArrowLeft' ? -KEY_STEP : KEY_STEP;
      const startWidth = widthOnScreen();
      change((current) => draggedFolderPane(current, startWidth, step));
    }
  };

  const Chevron = pane.open ? ChevronLeft : ChevronRight;
  const action = pane.open ? 'Hide folders' : 'Show folders';
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Folder pane width"
      tabIndex={0}
      title="Drag to resize the folders. Double-click to hide or show them."
      data-testid="folder-pane-bar"
      className={'group relative z-10 h-full w-1.5 shrink-0 cursor-col-resize touch-none select-none border-r border-border transition-colors focus-visible:outline-none focus-visible:bg-primary/40 '
        + (dragging ? 'bg-primary/50' : 'bg-muted/40 hover:bg-primary/30')}
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={toggle}
      onKeyDown={onKey}
    >
      <button
        type="button"
        aria-label={action}
        aria-expanded={pane.open}
        title={action}
        // The handle is a press, not the start of a drag.
        onPointerDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onClick={toggle}
        className={'absolute left-1/2 top-1/2 flex h-10 w-4 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100 '
          + (pane.open && !dragging ? 'opacity-60' : 'opacity-100')}
      >
        <Chevron aria-hidden className="h-3 w-3" />
      </button>
    </div>
  );
};

export default FolderPaneBar;
