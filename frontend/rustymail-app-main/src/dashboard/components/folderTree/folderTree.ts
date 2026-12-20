// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The account's folders as a tree. The server lists folders by their full names
// ("Jobs/2417 Hollis/Client"); the tree is read out of those names.

export interface FolderCount {
  name: string;
  total_messages: number;
  unseen_messages: number;
}

export interface FolderNode {
  // The last part of the name, as the row shows it.
  label: string;
  // The full folder name, as the server knows it.
  path: string;
  // False for a level that only exists as part of other folders' names.
  isFolder: boolean;
  // Unread mail in this folder itself.
  unseen: number;
  // Unread mail in this folder and every folder under it.
  unseenWithin: number;
  children: FolderNode[];
}

export const INBOX = 'INBOX';
// Mail servers separate the levels of a folder name with one of these.
const DELIMITERS = ['/', '.'];
// After the inbox, the folders every account has come before the owner's own.
const WELL_KNOWN_ORDER = ['drafts', 'sent', 'sent items', 'sent mail', 'archive', 'junk', 'spam', 'trash', 'deleted items'];
const LABELS: Record<string, string> = { [INBOX]: 'Inbox' };

// The separator these names use: the first of the known ones that any name has.
export function folderDelimiter(names: string[]): string {
  return DELIMITERS.find((delimiter) => names.some((name) => name.includes(delimiter))) ?? DELIMITERS[0];
}

function rank(node: FolderNode): number {
  if (node.path === INBOX) return -1;
  const known = WELL_KNOWN_ORDER.indexOf(node.label.toLowerCase());
  return known === -1 ? WELL_KNOWN_ORDER.length : known;
}

function sortLevel(nodes: FolderNode[]): FolderNode[] {
  for (const node of nodes) {
    sortLevel(node.children);
    node.unseenWithin = node.unseen + node.children.reduce((sum, child) => sum + child.unseenWithin, 0);
  }
  return nodes.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, undefined, { numeric: true }));
}

export function folderTree(folders: FolderCount[]): FolderNode[] {
  const delimiter = folderDelimiter(folders.map((folder) => folder.name));
  const roots: FolderNode[] = [];
  const byPath = new Map<string, FolderNode>();
  const nodeAt = (path: string): FolderNode => {
    const existing = byPath.get(path);
    if (existing) return existing;
    const cut = path.lastIndexOf(delimiter);
    const label = cut === -1 ? path : path.slice(cut + delimiter.length);
    const node: FolderNode = { label: LABELS[path] ?? label, path, isFolder: false, unseen: 0, unseenWithin: 0, children: [] };
    byPath.set(path, node);
    (cut === -1 ? roots : nodeAt(path.slice(0, cut)).children).push(node);
    return node;
  };
  for (const folder of folders) {
    const node = nodeAt(folder.name);
    node.isFolder = true;
    node.unseen = folder.unseen_messages;
  }
  return sortLevel(roots);
}

// The folders above `path`, outermost first: the rows that must be open for it to show.
export function ancestorPaths(path: string, delimiter: string): string[] {
  const parts = path.split(delimiter);
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join(delimiter));
}

// The rows to draw, top to bottom, leaving out what is inside a collapsed folder.
export function visibleRows(nodes: FolderNode[], collapsed: ReadonlySet<string>, depth = 0): { node: FolderNode; depth: number }[] {
  return nodes.flatMap((node) => [
    { node, depth },
    ...(collapsed.has(node.path) ? [] : visibleRows(node.children, collapsed, depth + 1)),
  ]);
}

// Use the actual mailbox path for all reads and syncs. Only the display name
// is shortened. Ignore similarly named project subfolders and non-selectable groups.
const SENT_NAMES = [
  'Sent Items', 'Sent', 'INBOX.Sent', 'Sent Messages', 'Sent Mail',
  '[Gmail]/Sent Mail', '[Google Mail]/Sent Mail', 'INBOX/Sent',
  'INBOX.Sent Items', 'INBOX/Sent Items', 'INBOX.Sent Mail', 'INBOX/Sent Mail',
];

export function sentFolder(folders: { name: string; attributes?: string[] }[]): string | undefined {
  const has = (folder: typeof folders[number], flag: string) =>
    folder.attributes?.some(value => value.replace(/^\\/, '').toLowerCase() === flag);
  const selectable = folders.filter(folder => !has(folder, 'noselect'));
  const marked = selectable.find(folder => has(folder, 'sent'));
  if (marked) return marked.name;
  for (const name of SENT_NAMES) {
    const match = selectable.find(folder => folder.name.toLowerCase() === name.toLowerCase());
    if (match) return match.name;
  }
}

// Lift an existing nested Sent mailbox, including its children, to the top
// level. An empty path is a discovery button and must never reach the API.
export function mailFolderTree(folders: FolderCount[], sentPath?: string): FolderNode[] {
  const roots = folderTree(folders);
  function detach(nodes: FolderNode[]): FolderNode | undefined {
    for (const [index, node] of nodes.entries()) {
      if (node.path === sentPath) return nodes.splice(index, 1)[0];
      const nested = detach(node.children);
      if (nested) {
        node.unseenWithin -= nested.unseenWithin;
        if (!node.isFolder && !node.children.length) nodes.splice(index, 1);
        return nested;
      }
    }
  }
  const sent = detach(roots) ?? {
    path: sentPath ?? '', isFolder: !!sentPath, unseen: 0, unseenWithin: 0, children: [],
  };
  const after = ['deleted', 'deleted items', 'drafts', 'inbox']
    .map(name => roots.findIndex(node => node.label.toLowerCase() === name))
    .find(index => index >= 0);
  roots.splice((after ?? -1) + 1, 0, { ...sent, label: 'Sent' });
  return roots;
}
