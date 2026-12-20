// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import React, { useRef, useState } from 'react';
import './PaneDivider.css';

interface PaneDividerProps {
  label: string;
  width: number;
  minimum: number;
  maximum: number;
  reset: () => void;
  resize: (value: number, commit: boolean) => void;
}

// Capture on the divider so a drag can continue over the message or outside
// the window. The wider pointer target occupies no horizontal layout space.
export default function PaneDivider({ label, width, minimum, maximum, reset, resize }: PaneDividerProps) {
  const drag = useRef<{ id: number; offset: number; last?: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 24 : 8;
    const widths: Record<string, number> = {
      ArrowLeft: width - step, ArrowRight: width + step, Home: minimum,
      End: maximum,
    };
    if (event.key !== 'Enter' && !Object.prototype.hasOwnProperty.call(widths, event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Enter') reset();
    else resize(widths[event.key], true);
  };

  return (
    <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label={label}
      aria-valuemin={minimum} aria-valuemax={maximum} aria-valuenow={width}
      aria-valuetext={`${width} pixels`} title="Drag to resize · Double-click to reset"
      className="pane-divider" data-dragging={dragging}
      onKeyDown={onKeyDown}
      onDoubleClick={reset}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, offset: event.clientX - width };
        setDragging(true);
      }}
      onPointerMove={event => {
        if (drag.current?.id !== event.pointerId) return;
        drag.current.last = event.clientX - drag.current.offset;
        resize(drag.current.last, false);
      }}
      onLostPointerCapture={event => {
        if (drag.current?.id !== event.pointerId) return;
        const last = drag.current.last;
        drag.current = null;
        setDragging(false);
        if (last !== undefined) resize(last, true);
      }}
    />
  );
}
