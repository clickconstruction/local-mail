// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The words of the sender menu: what each setting says about itself in the state it is in.

import type { Group } from '../emailList/inbox';
import { categoryFor, type GroupMode, type SenderPrefs } from './senderPrefs';

export const CATEGORY_LABELS: Record<Group, string> = {
  people: 'People', notifications: 'Notifications', newsletters: 'Newsletters' };

const ONE_OF: Record<Group, string> = { people: 'a person', notifications: 'a notification', newsletters: 'a newsletter' };

export const GROUP_LABELS: Record<GroupMode, string> = { off: 'Off', sender: 'By sender', domain: 'By domain' };

export function groupHelp(mode: GroupMode, domain: string): string {
  if (mode === 'domain') return 'One row for everyone at ' + domain;
  return mode === 'sender' ? 'One row for all their mail' : 'One row per mail';
}

/** Why "with People" is on, off, or not theirs to change. */
export function withPeopleHelp(prefs: SenderPrefs, automatic: Group): string {
  const category = categoryFor(prefs, automatic);
  if (category === 'people') return 'Already listed with People';
  if (prefs.priority) return 'Priority mail is always with People';
  return prefs.with_people ? 'Stays ' + ONE_OF[category] + ', listed with People in Focus'
    : 'Listed under ' + CATEGORY_LABELS[category] + ' in Focus';
}

/** Whether "with People" is a choice at all: people and priority senders are there already. */
export const withPeopleLocked = (prefs: SenderPrefs, automatic: Group) =>
  categoryFor(prefs, automatic) === 'people' || !!prefs.priority;

export function notifyHelp(prefs: SenderPrefs, automatic: Group): string {
  if (prefs.notify !== undefined) return prefs.notify ? 'On, set by you' : 'Off, set by you';
  if (prefs.priority) return 'On for priority senders';
  const category = categoryFor(prefs, automatic);
  return category === 'people' ? 'On for People' : 'Off for ' + CATEGORY_LABELS[category] + ' unless you turn it on';
}

/** What a toast says after the group choice changes. */
export function groupChanged(mode: GroupMode, name: string, domain: string, wasDomain: boolean): string {
  if (mode === 'domain') return 'Everyone at ' + domain + ' is now one row';
  if (mode === 'sender') return name + ' is now one row' + (wasDomain ? '; others at ' + domain + ' are separate again' : '');
  return wasDomain ? 'Mail from ' + domain + ' is one row per mail again' : name + ' is one row per mail again';
}

/** A sender's settings in a few words, for the list of senders the owner has adjusted. */
export function describePrefs(prefs: SenderPrefs, groupedDomain?: string): string {
  const parts = [
    prefs.category && CATEGORY_LABELS[prefs.category],
    groupedDomain ? 'one row with ' + groupedDomain : prefs.grouped && 'one row',
    prefs.priority && 'priority',
    prefs.with_people && 'with People',
    prefs.notify !== undefined && (prefs.notify ? 'notifies' : 'quiet'),
  ];
  return parts.filter(Boolean).join(' · ');
}
