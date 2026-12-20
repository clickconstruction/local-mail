// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// https://mozilla.org/MPL/2.0/

import type { DecideRequest } from '../process/processTypes';

export const trashKey = (account: string) => 'localMail.trashFolder:' + account;
export const trashHelp = 'Choose a Trash folder in Developer → Accounts for this mailbox.';

export function trashOverride(account: string): string {
  try { return localStorage.getItem(trashKey(account)) ?? ''; }
  catch { throw new Error('Couldn’t read your Trash setting. No mail was moved.'); }
}

export function trashChoices(names: string[]) {
  return names.filter(name => name && name === name.trim() &&
    !/^(inbox|archive|archives|all mail|sent|sent mail|sent items|drafts|outbox)$/i.test(name.split(/[/.]/).pop()!));
}

function uniquePath(names: string[], pattern: RegExp) {
  const choices = names.filter(name => pattern.test(name));
  return choices.length === 1 ? choices[0] : undefined;
}

export function archiveFolder(names: string[], override = '') {
  const folder = uniquePath(names, /^(?:INBOX[./])?Archives?$/i);
  return folder && folder !== override ? folder : undefined;
}

// Older bundled servers check special-use flags and the usual Trash names,
// but miss Outlook's plain "Deleted". Never retry an uncertain move.
export function missingTrash(status: number, message: string) {
  return status === 400 && /^(?:Bad request: )?This account has no trash folder\.$/.test(message);
}

export function trashMove(request: DecideRequest, names: string[], override: string): DecideRequest {
  const choices = trashChoices(names);
  const path = override || uniquePath(choices, /^(?:INBOX[./])?Deleted$/i);
  if (!path || !choices.includes(path)) throw new Error(trashHelp);
  if (path === request.folder) throw new Error('This message is already in Trash.');
  // 'file' is the server's undoable move to an exact existing folder.
  return { account_id: request.account_id, folder: request.folder, uids: request.uids,
    outcome: 'file', to_folder: path, create_folder: false, remember: false };
}

// Only offer a separate permanent action in a recognizable Trash preview.
export function inTrash(account: string, path: string, attributes: string[] = []) {
  try {
    const override = trashOverride(account);
    return override ? path === override : attributes.some(flag => /^\\?trash$/i.test(flag)) ||
      /^(?:(?:INBOX|\[Gmail\])[./])?(?:Trash|Deleted Items|Deleted Messages|Deleted|Bin)$/i.test(path);
  } catch { return false; }
}
