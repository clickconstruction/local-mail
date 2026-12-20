// This Source Code Form is subject to the Mozilla Public License, v. 2.0.
// https://mozilla.org/MPL/2.0/

// The server supplies a mailbox address separately from the display name.
// Share the exact address across accounts, never a domain or a missing sender.
export function imageSender(from: string | null | undefined): string | null {
  const address = from?.trim().toLowerCase();
  return address && /^[^@\s<>,;]+@[^@\s<>,;]+$/.test(address) ? address : null;
}

const keyFor = (sender: string) => 'localMail.showImages.' + sender;
const unsaved = new Map<string, boolean>();

export function imagesAllowed(sender: string): boolean {
  if (unsaved.has(sender)) return unsaved.get(sender)!;
  try { return localStorage.getItem(keyFor(sender)) === 'yes'; }
  catch { return false; }
}

export function rememberImages(sender: string, enabled: boolean): boolean {
  try {
    if (enabled) localStorage.setItem(keyFor(sender), 'yes');
    else localStorage.removeItem(keyFor(sender));
    unsaved.delete(sender);
    return true;
  } catch {
    // Keep Hide effective even if a previous opt-in cannot be removed from disk.
    unsaved.set(sender, enabled);
    return false;
  }
}
