// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The snooze picker: a short list of times that make sense now, each with the
// moment it stands for, and a field that reads a typed time. It hangs under the
// reader's bar and names the mail it is for. The list has the keys first.

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, BellOff, Clock, Undo2 } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import { WAKE_NOW_KEY, pickerKey } from './snoozeKeys';
import { presetsFor, readTyped, resolvedLabel, wakeLabel } from './snoozeTimes';

const WIDTH_PX = 336;
const EDGE_GAP_PX = 8;
// The reader's bar, which the picker hangs under.
const BAR_HEIGHT_PX = 46;

interface Row {
  label: string;
  /** The number that picks the row at once. */
  key?: number;
  time?: Date;
  wakeNow?: boolean;
  problem?: boolean;
}

export interface SnoozePickerProps {
  /** Who the mail is from and what it is about, so the picker says which mail it acts on. */
  about: string;
  /** When the mail is due back, if it is snoozed already: the picker then changes that. */
  snoozedUntil?: Date;
  /** What the picker hangs from: the mail panes, under the reader's bar at their right edge. */
  anchor: DOMRect | null;
  alert: boolean;
  onAlertChange: (alert: boolean) => void;
  onChoose: (time: Date) => void;
  onWakeNow: () => void;
  onClose: () => void;
}

function place(anchor: DOMRect | null): React.CSSProperties {
  if (!anchor) return { top: BAR_HEIGHT_PX + EDGE_GAP_PX, right: EDGE_GAP_PX };
  const left = Math.max(EDGE_GAP_PX, Math.min(anchor.right - WIDTH_PX - EDGE_GAP_PX, window.innerWidth - WIDTH_PX - EDGE_GAP_PX));
  return { top: anchor.top + BAR_HEIGHT_PX, left };
}

const SnoozePicker: React.FC<SnoozePickerProps> = ({ about, snoozedUntil, anchor, alert, onAlertChange, onChoose, onWakeNow, onClose }) => {
  const now = new Date(useNow());
  const [typed, setTyped] = useState('');
  const [index, setIndex] = useState(0);
  const [inField, setInField] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);

  // The keys come here while the picker is open and go back where they were after.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    (inField ? field.current : list.current)?.focus({ preventScroll: true });
  }, [inField]);

  const read = readTyped(typed, now);
  const rows: Row[] = read
    ? [read.time ? { label: 'Snooze until', time: read.time } : { label: read.problem, problem: true }]
    : [
        ...presetsFor(now).map((preset, at) => ({ ...preset, key: at + 1 })),
        ...(snoozedUntil ? [{ label: 'Back to Inbox now', key: WAKE_NOW_KEY, wakeNow: true }] : []),
      ];
  const current = Math.min(index, rows.length - 1);

  const choose = (row: Row | undefined) => {
    if (!row || row.problem) return;
    if (row.wakeNow) onWakeNow();
    else if (row.time) onChoose(row.time);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    // Nothing behind the picker hears its keys: not the list's Delete, not another S.
    event.stopPropagation();
    const action = pickerKey(event, inField);
    if (!action) return;
    event.preventDefault();
    if (action.do === 'close') onClose();
    else if (action.do === 'choose') choose(rows[current]);
    else if (action.do === 'quick') choose(rows.find((row) => row.key === action.key));
    else if (action.do === 'field') setInField(!inField);
    else if (action.do === 'type') {
      setTyped(action.text);
      setIndex(0);
      setInField(true);
    } else if (action.by === -1 && current === 0) setInField(true);
    else {
      setIndex(Math.max(0, Math.min(current + action.by, rows.length - 1)));
      if (!typed) setInField(false);
    }
  };

  return createPortal(
    <>
      {/* A press anywhere else puts the picker away. Nothing is dimmed: the mail stays readable. */}
      <div className="fixed inset-0 z-40" onMouseDown={onClose} aria-hidden />
      <div role="dialog" aria-label="Snooze" onKeyDown={onKeyDown} data-testid="snooze-picker"
        className="fixed z-50 overflow-hidden rounded-lg border bg-popover text-sm text-popover-foreground shadow-xl"
        style={{ width: WIDTH_PX, maxWidth: `calc(100vw - ${EDGE_GAP_PX * 2}px)`, ...place(anchor) }}>
        <div className="flex items-center gap-2 px-3 pt-2.5 font-semibold">
          <Clock aria-hidden className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          {snoozedUntil ? `Snoozed until ${wakeLabel(snoozedUntil, now)}` : 'Snooze until…'}
        </div>
        <p className="truncate px-3 pb-2 text-xs text-muted-foreground" title={about}>{about}</p>
        <div className="mx-2 mb-1.5">
          <input ref={field} value={typed} aria-label="Type a time"
            placeholder="Type a time: fri 3pm, in 2 hours, jan 15"
            onChange={(event) => { setTyped(event.target.value); setIndex(0); }}
            onFocus={() => setInField(true)}
            className="h-8 w-full rounded-md border bg-transparent px-2 outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/30" />
        </div>
        <ul ref={list} role="listbox" tabIndex={-1} aria-label="When to bring it back" className="px-1 pb-1 outline-none">
          {rows.map((row, at) => (
            <li key={row.label} role="option" aria-selected={at === current && !row.problem}
              onMouseEnter={() => setIndex(at)} onClick={() => choose(row)}
              className={'flex items-center gap-2 rounded-md px-2 py-1.5 ' +
                (row.problem ? 'text-muted-foreground' : 'cursor-pointer ') +
                (at === current && !row.problem ? 'bg-accent text-accent-foreground ' : '') +
                (row.wakeNow ? 'mt-1 rounded-t-none border-t pt-2' : '')}>
              <span className="w-4 shrink-0 text-center font-mono text-[11px] text-muted-foreground" aria-hidden>
                {row.wakeNow ? <Undo2 className="inline h-3.5 w-3.5" /> : row.key ?? ''}
              </span>
              <span className="min-w-0 flex-1 truncate">{row.label}</span>
              {row.key !== undefined && row.wakeNow && <kbd className="font-mono text-[11px] text-muted-foreground">{row.key}</kbd>}
              {row.time && <span className="shrink-0 whitespace-nowrap text-xs tabular-nums opacity-80">{resolvedLabel(row.time, now)}</span>}
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 border-t px-2 py-1.5 text-xs text-muted-foreground">
          <button type="button" aria-pressed={alert} onClick={() => onAlertChange(!alert)}
            title={alert ? 'A Mac notification will say when it is back. Press to turn off.' : 'Comes back quietly. Press for a Mac notification as well.'}
            className={'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ' +
              (alert ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'hover:bg-muted hover:text-foreground')}>
            {alert ? <Bell aria-hidden className="h-3.5 w-3.5" /> : <BellOff aria-hidden className="h-3.5 w-3.5" />}
            Notify me
          </button>
          <span className="ml-auto whitespace-nowrap">
            {inField ? '↵ snooze · ↓ presets · Esc' : '1–9 pick · Tab type · S or Esc close'}
          </span>
        </div>
      </div>
    </>,
    document.body
  );
};

export default SnoozePicker;
