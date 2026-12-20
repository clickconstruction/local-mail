// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Pure rules of the Process screen: its keys, the order of its queue, finding a
// folder by typing, and how a decision and a due date read.

import type { MirrorStatus, Outcome, QueueItem } from './processTypes';

export type ProcessAction =
  | 'accept'
  | 'respond'
  | 'replyAll'
  | 'delegate'
  | 'defer'
  | 'file'
  | 'forward'
  | 'trash'
  | 'skip'
  | 'archive'
  | 'undo';

// Process uses Spark Desktop's keys where the action exists. Keep the older
// Skip and Trash keys as aliases. Shift, not Caps Lock, selects sender-only Reply.
const ACTION_KEYS: Record<string, ProcessAction> = {
  enter: 'accept',
  r: 'replyAll',
  d: 'delegate',
  t: 'defer',
  m: 'file',
  f: 'forward',
  backspace: 'trash',
  delete: 'trash',
  '#': 'trash',
  arrowright: 'skip',
  s: 'skip',
  e: 'archive',
  z: 'undo',
};

type Modifiers = Partial<Pick<KeyboardEvent, 'metaKey' | 'altKey' | 'ctrlKey' | 'shiftKey'>>;

export function actionForKey(key: string, modifiers: Modifiers = {}): ProcessAction | null {
  const name = key.toLowerCase();
  if (modifiers.ctrlKey || modifiers.altKey) return null;
  if (modifiers.metaKey && !modifiers.shiftKey && name === 'z') return 'undo';
  if (modifiers.metaKey) return modifiers.shiftKey && name === 'm' ? 'file' : null;
  if (name === 'e' && modifiers.shiftKey) return null;
  if (name === 'r' && modifiers.shiftKey) return 'respond';
  // Leave modified navigation and deletion to the system.
  if (modifiers.shiftKey && name.length > 1) return null;
  return Object.prototype.hasOwnProperty.call(ACTION_KEYS, name) ? ACTION_KEYS[name] : null;
}

const KEY_NAMES: Record<string, string> = { enter: 'Enter', backspace: '⌫', arrowright: '→' };

export function keyForAction(action: ProcessAction): string {
  if (action === 'respond') return '⇧R';
  const key = Object.keys(ACTION_KEYS).find(candidate => ACTION_KEYS[candidate] === action) ?? '';
  return KEY_NAMES[key] ?? key.toUpperCase();
}

export function shortcutHint(action: ProcessAction): string {
  switch (action) {
    case 'file': return 'M or ⌘⇧M';
    case 'respond': return '⇧R, sender only';
    case 'trash': return 'Delete or #';
    case 'skip': return '→ or S';
    default: return keyForAction(action);
  }
}

export const OUTCOME_LABELS: Record<Outcome | 'replyAll', string> = {
  file: 'File',
  respond: 'Reply',
  replyAll: 'Reply All',
  defer: 'Defer to a task',
  delegate: 'Delegate',
  forward: 'Forward',
  trash: 'Delete',
};

// Cached envelopes contain bare addresses. To takes precedence over Cc.
// Never infer a group from the preview or copy a blind recipient.
export function replyAllRecipients(
  account: string,
  sender: string | null,
  envelope: { to_addresses: string[]; cc_addresses?: string[] }
): { to: string[]; cc: string[] } | null {
  if (!account?.trim() || !sender?.trim() || !Array.isArray(envelope.to_addresses)
    || !Array.isArray(envelope.cc_addresses)) return null;
  const seen = new Set([account.trim().toLowerCase()]);
  const unique = (addresses: string[]) => addresses.map(address => address.trim()).filter(address => {
    const key = address.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const addresses = [sender, ...envelope.to_addresses, ...envelope.cc_addresses];
  if (addresses.some(address => typeof address !== 'string' || /[,;\r\n]/.test(address))) return null;
  const to = unique([sender, ...envelope.to_addresses]);
  const cc = unique(envelope.cc_addresses);
  // A message sent by this account might have only a Cc recipient left.
  if (!to.length && cc.length) to.push(cc.shift()!);
  return to.length ? { to, cc } : null;
}

// The empty choice keeps Delete. An archive destination is always chosen by
// the owner, never inferred from a provider or folder name.
export const archiveKey = (accountId: string) => `rustymail_process_archive:${accountId}`;

export function removalChoice(archive: string, folders: string[]) {
  if (!archive) return { outcome: 'trash' as const, folder: null, label: 'Delete' };
  // A stale selection must never silently turn Archive into Delete.
  if (!folders.includes(archive)) return null;
  return { outcome: 'file' as const, folder: { folder: archive, isNew: false }, label: 'Archive' };
}

// Skipped mails go to the end of the queue, in the order they were skipped.
export function queueOrder(items: QueueItem[], skippedUids: number[]): QueueItem[] {
  const skipped = skippedUids
    .map((uid) => items.find((item) => item.uid === uid))
    .filter((item): item is QueueItem => item !== undefined);
  return [...items.filter((item) => !skippedUids.includes(item.uid)), ...skipped];
}

// Folders whose name has every typed word in it, shortest name first.
export function matchingFolders(folders: string[], typed: string, limit: number): string[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return folders
    .filter((folder) => words.every((word) => folder.toLowerCase().includes(word)))
    .sort((a, b) => a.length - b.length || a.localeCompare(b))
    .slice(0, limit);
}

// A typed name that is no folder yet can be made one.
export function canCreateFolder(folders: string[], typed: string): boolean {
  const name = typed.trim();
  return name !== '' && !folders.some((folder) => folder.toLowerCase() === name.toLowerCase());
}

const DONE_VERBS: Record<Outcome, string> = {
  file: 'Filed',
  respond: 'Answered',
  defer: 'Deferred',
  delegate: 'Delegated',
  forward: 'Forwarded',
  trash: 'Trashed',
};

// What the undo bar says about the last decision.
export function decisionSummary(outcome: Outcome, subject: string, toFolder: string | null, count: number): string {
  const what = count === 1 ? `“${subject || '(no subject)'}”` : `${count} mails`;
  const where = toFolder && outcome !== 'trash' ? `, filed in ${toFolder}` : '';
  return `${DONE_VERBS[outcome]} ${what}${outcome === 'file' ? where.replace(', filed', '') : where}`;
}

export interface MirrorNote {
  text: string;
  // What went wrong, for a closer look.
  detail?: string;
  isProblem: boolean;
  // Whether the note leads to the Connect screen, where this is put right.
  leadsToConnect: boolean;
}

// What a list says about Todo Tooling once it has been asked; nothing before that.
export function mirrorNote(status: MirrorStatus | undefined): MirrorNote | null {
  if (!status) return null;
  if (!status.connected) return { text: 'Kept here only. Connect Todo Tooling', isProblem: false, leadsToConnect: true };
  const failed = status.failed ?? [];
  if (failed.length > 0) {
    const entries = failed.length === 1 ? '1 entry is' : `${failed.length} entries are`;
    return { text: `${entries} not in step with Todo Tooling`, detail: failed.join('\n'), isProblem: true, leadsToConnect: true };
  }
  return { text: 'In step with Todo Tooling', isProblem: false, leadsToConnect: false };
}

export interface DueLabel {
  text: string;
  isOverdue: boolean;
}

const MS_PER_DAY = 86_400_000;

// A due date as the lists show it, counted in whole days from `today` (YYYY-MM-DD).
export function dueLabel(dueOn: string | null, today: string): DueLabel | null {
  if (!dueOn) return null;
  const days = Math.round((Date.parse(dueOn) - Date.parse(today)) / MS_PER_DAY);
  if (Number.isNaN(days)) return null;
  if (days < 0) return { text: `${-days} day${days === -1 ? '' : 's'} overdue`, isOverdue: true };
  if (days === 0) return { text: 'Due today', isOverdue: false };
  if (days === 1) return { text: 'Due tomorrow', isOverdue: false };
  return { text: `Due in ${days} days`, isOverdue: false };
}

// The upper limit is the original full-size panel. Editors temporarily need
// more room than action icons, without overwriting the user's saved width.
export const PROCESS_WIDTH = { min: 56, initial: 196, editor: 218, max: 246 };

export function processWidth(value: number, editing = false) {
  const { min, initial, editor, max } = PROCESS_WIDTH;
  const width = Number.isFinite(value) ? Math.round(value) : initial;
  return Math.max(editing ? editor : min, Math.min(max, width));
}
