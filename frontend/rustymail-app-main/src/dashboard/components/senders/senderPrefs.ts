// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the owner has decided about a sender, and how those decisions combine.
// Pure: no storage and no React, so the list, the menu and a server can share the rules.

import { groups, type Group } from '../emailList/inbox';

export type GroupMode = 'off' | 'sender' | 'domain';

export interface SenderPrefs {
  /** Which Focus section their mail belongs to. Absent: decided mail by mail. */
  category?: Group;
  /** One row for all of this sender's mail. */
  grouped?: boolean;
  /** Marked in every list, and on top of People in Focus while unread. */
  priority?: boolean;
  /** Listed with People in Focus without becoming a person. */
  withPeople?: boolean;
  /** Absent: people and priority senders notify, the rest stay quiet. */
  notify?: boolean;
}

export interface SenderPrefStore {
  /** By lower-cased address. */
  senders: Record<string, SenderPrefs>;
  /** Domains whose mail is one row. A domain also covers its subdomains. */
  groupedDomains: string[];
}

export const EMPTY_STORE: SenderPrefStore = { senders: {}, groupedDomains: [] };

export const addressKey = (address: string | null | undefined) => (address ?? '').trim().toLowerCase();

export function domainOf(address: string | null | undefined): string {
  const key = addressKey(address);
  const at = key.lastIndexOf('@');
  return at < 0 ? '' : key.slice(at + 1);
}

/** Triage's sender rules read a domain the same way: it also matches its subdomains. */
export const domainCovers = (domain: string, host: string) => host === domain || host.endsWith('.' + domain);

export const isSharedProvider = (domain: string, shared: readonly string[]) =>
  shared.some(provider => domainCovers(provider, domain));

export const prefsFor = (store: SenderPrefStore, address: string | null | undefined): SenderPrefs =>
  store.senders[addressKey(address)] ?? {};

export function groupedDomainFor(store: SenderPrefStore, address: string | null | undefined): string | undefined {
  const host = domainOf(address);
  return host ? store.groupedDomains.find(domain => domainCovers(domain, host)) : undefined;
}

/** A grouped domain wins over the sender's own choice: its senders share one row. */
export function groupModeFor(store: SenderPrefStore, address: string | null | undefined): GroupMode {
  if (groupedDomainFor(store, address)) return 'domain';
  return prefsFor(store, address).grouped ? 'sender' : 'off';
}

/** The row this sender's mail collapses into, if any. */
export function groupKeyFor(store: SenderPrefStore, address: string | null | undefined): string | undefined {
  const domain = groupedDomainFor(store, address);
  if (domain) return 'domain:' + domain;
  return prefsFor(store, address).grouped ? 'sender:' + addressKey(address) : undefined;
}

/** Change some of a sender's settings. A setting given as undefined or false goes back to automatic. */
export function withSender(store: SenderPrefStore, address: string, patch: Partial<SenderPrefs>): SenderPrefStore {
  const key = addressKey(address);
  if (!key) return store;
  const merged = { ...store.senders[key], ...patch };
  const kept = Object.fromEntries(Object.entries(merged).filter(([name, value]) =>
    name === 'notify' ? value !== undefined : !!value)) as SenderPrefs;
  const senders = { ...store.senders };
  if (Object.keys(kept).length) senders[key] = kept;
  else delete senders[key];
  return { ...store, senders };
}

/** Off, by sender or by domain. Leaving a grouped domain ungroups everyone at it. */
export function withGroupMode(store: SenderPrefStore, address: string, mode: GroupMode): SenderPrefStore {
  const covering = groupedDomainFor(store, address);
  const groupedDomains = store.groupedDomains.filter(domain => domain !== covering);
  const host = domainOf(address);
  if (mode === 'domain' && host) groupedDomains.push(covering ?? host);
  return withSender({ ...store, groupedDomains }, address, { grouped: mode === 'sender' });
}

/** Everything about this sender back to automatic, the domain's grouping included. */
export function resetSender(store: SenderPrefStore, address: string): SenderPrefStore {
  const ungrouped = withGroupMode(store, address, 'off');
  const senders = { ...ungrouped.senders };
  delete senders[addressKey(address)];
  return { ...ungrouped, senders };
}

export const isAdjusted = (store: SenderPrefStore, address: string | null | undefined) =>
  !!store.senders[addressKey(address)] || !!groupedDomainFor(store, address);

/** What the sender is: the owner's choice, else what Local Mail made of this mail. */
export const categoryFor = (prefs: SenderPrefs, automatic: Group): Group => prefs.category ?? automatic;

/** Where Focus lists their mail. Priority and "with People" move it without changing what it is. */
export const sectionFor = (prefs: SenderPrefs, automatic: Group): Group =>
  prefs.priority || prefs.withPeople ? 'people' : categoryFor(prefs, automatic);

export const notifies = (prefs: SenderPrefs, automatic: Group): boolean =>
  prefs.notify ?? (!!prefs.priority || categoryFor(prefs, automatic) === 'people');

const flags = ['grouped', 'priority', 'withPeople', 'notify'] as const;

function readPrefs(value: unknown): SenderPrefs | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  const prefs: SenderPrefs = {};
  if (groups.includes(raw.category as Group)) prefs.category = raw.category as Group;
  for (const flag of flags) if (typeof raw[flag] === 'boolean') prefs[flag] = raw[flag] as boolean;
  return Object.keys(prefs).length ? prefs : undefined;
}

/** Saved preferences, with anything unreadable left out rather than trusted. */
export function readStore(value: string | null): SenderPrefStore {
  try {
    const raw = JSON.parse(value ?? '{}') as Partial<SenderPrefStore>;
    const senders: Record<string, SenderPrefs> = {};
    for (const [address, saved] of Object.entries(raw.senders ?? {})) {
      const prefs = readPrefs(saved);
      if (prefs && address.includes('@') && address === addressKey(address)) senders[address] = prefs;
    }
    const groupedDomains = Array.isArray(raw.groupedDomains)
      ? raw.groupedDomains.filter((domain): domain is string => typeof domain === 'string' && domain !== '')
      : [];
    return { senders, groupedDomains };
  } catch {
    return EMPTY_STORE;
  }
}
