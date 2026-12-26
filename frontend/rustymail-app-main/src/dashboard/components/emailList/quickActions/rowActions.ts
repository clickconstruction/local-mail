// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Pure rules of a mail row's quick actions: which there are, where each sits, which
// key asks for it and which mail a key acts on. The letters are the Process screen's
// own, so a key learned on one screen works on the other. Snooze keeps its own key,
// which its own listener answers (snooze/useListSnooze.tsx).

import { actionForKey, keyForAction, type ProcessAction } from '../../process/processLogic.ts';
import { SNOOZE_KEY } from '../../snooze/snoozeKeys.ts';
import { isDeleteKey, type KeyPress, type KeyTarget } from '../removal.ts';

export type RowAction = 'reply' | 'forward' | 'task' | 'waiting' | 'snooze' | 'wake' | 'move' | 'trash';

export interface RowActionSpec {
  action: RowAction;
  label: string;
  // On the strip itself, or only in its More menu.
  onStrip: boolean;
}

// In the order of the More menu, one inner list per group. The strip shows the ones
// marked for it in the same order, so Delete is always its last action.
export const ROW_ACTION_GROUPS: readonly (readonly RowActionSpec[])[] = [
  [
    { action: 'reply', label: 'Reply', onStrip: true },
    { action: 'forward', label: 'Forward', onStrip: false },
  ],
  [
    { action: 'task', label: 'Add to Tasks', onStrip: true },
    { action: 'waiting', label: 'Waiting on someone', onStrip: false },
  ],
  [
    { action: 'snooze', label: 'Snooze', onStrip: true },
    { action: 'wake', label: 'Back to Inbox now', onStrip: false },
    { action: 'move', label: 'Move to folder', onStrip: true },
  ],
  [{ action: 'trash', label: 'Delete', onStrip: true }],
];

/** What snooze is for one row. Left out where mail cannot be snoozed. */
export interface RowSnoozeState {
  // Put away and not back yet: the row is in the Snoozed list.
  isAsleep: boolean;
}

const CHANGE_SNOOZE_LABEL = 'Change snooze';

// Snooze is offered only where mail can be snoozed, and bringing a mail back only while it is put away.
function offered(spec: RowActionSpec, snooze: RowSnoozeState | undefined): boolean {
  if (spec.action === 'snooze') return snooze !== undefined;
  return spec.action !== 'wake' || snooze?.isAsleep === true;
}

/** The More menu's groups for one row. A mail already put away is offered a change of its time. */
export function rowActionGroupsFor(snooze?: RowSnoozeState): RowActionSpec[][] {
  return ROW_ACTION_GROUPS.map((group) =>
    group
      .filter((spec) => offered(spec, snooze))
      .map((spec) => (spec.action === 'snooze' && snooze?.isAsleep ? { ...spec, label: CHANGE_SNOOZE_LABEL } : spec)),
  );
}

/** The strip's own buttons for one row, in the More menu's order. */
export function stripActionsFor(snooze?: RowSnoozeState): RowActionSpec[] {
  return rowActionGroupsFor(snooze).flat().filter((spec) => spec.onStrip);
}

// What a quick action is on the Process screen, which then owns its key.
const PROCESS_ACTION: Partial<Record<RowAction, ProcessAction>> = {
  reply: 'respond',
  forward: 'forward',
  task: 'defer',
  waiting: 'delegate',
  move: 'file',
  trash: 'trash',
};

// What the Mac's delete key is drawn as.
const DELETE_KEY_CAP = '⌫';

/** The key drawn beside an action's name, or nothing for an action without one. */
export function keyCapFor(action: RowAction): string | undefined {
  if (action === 'trash') return DELETE_KEY_CAP;
  if (action === 'snooze') return SNOOZE_KEY.toUpperCase();
  const processAction = PROCESS_ACTION[action];
  return processAction && keyForAction(processAction);
}

const TYPING_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];

/**
 * The quick action a key press asks for, or null. The delete key keeps its own rules
 * (removal.ts), and the snooze key is left to snooze's own listener. A letter counts in either case, but not with Command, Control or Option
 * held, not as a held key repeating, and not while typing in a field.
 */
export function rowActionForKey(press: KeyPress, target?: KeyTarget | null): RowAction | null {
  if (isDeleteKey(press, target)) return 'trash';
  if (press.metaKey || press.ctrlKey || press.altKey || press.repeat) return null;
  if (target && (target.isContentEditable || TYPING_TAGS.includes((target.tagName ?? '').toUpperCase()))) return null;
  const processAction = actionForKey(press.key);
  if (!processAction) return null;
  return (Object.keys(PROCESS_ACTION) as RowAction[]).find((action) => PROCESS_ACTION[action] === processAction) ?? null;
}

/**
 * The mail a key acts on: the open mail, as the delete key always has. Pointing at
 * another row's strip (or putting the keyboard on it) aims the keys at that row, so
 * the key shown beside a button is true for the row it is shown on. A row that has
 * left the list is no longer pointed at.
 */
export function keyTargetUid(
  pointedUid: number | null | undefined,
  openUid: number | null | undefined,
  visibleUids: readonly number[],
): number | undefined {
  if (pointedUid != null && visibleUids.includes(pointedUid)) return pointedUid;
  return openUid != null && visibleUids.includes(openUid) ? openUid : undefined;
}

/** What is open on screen that may own the keys instead of the list. */
export interface KeyOwners {
  /** Dialogs and confirmations that are open. */
  dialogs: number;
  /** How many of those are the list's own: its preview of a mail. */
  ownDialogs: number;
  /** Open menus, which take letters to find their entries. */
  menus: number;
}

/**
 * Whether a key belongs to something else on screen. A compose window, a confirmation
 * or an open menu owns its keys. In the list's own preview only the delete key acts,
 * as it always has: the other actions open things the preview would cover.
 */
export function keyIsTaken(action: RowAction, owners: KeyOwners): boolean {
  if (owners.menus > 0 || owners.dialogs > owners.ownDialogs) return true;
  return owners.dialogs > 0 && action !== 'trash';
}
