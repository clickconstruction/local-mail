// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The settings half of the sender menu: category, grouping, priority, where Focus
// lists the sender, and notifications. Every change goes out as a whole new store.

import React from 'react';
import { Bell, BellOff, Check, ChevronsUpDown, Layers, Newspaper, RotateCcw, Users, Zap, type LucideIcon } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { groups, type Group } from '../emailList/inbox';
import { SENDER_NOTIFICATIONS, SHARED_MAIL_PROVIDERS } from './senderConfig';
import { categoryFor, domainOf, groupedDomainFor, groupModeFor, isSharedProvider, notifies, prefsFor, withGroupMode, withSender,
  type GroupMode, type SenderPrefStore } from './senderPrefs';
import { CATEGORY_LABELS, GROUP_LABELS, groupChanged, groupHelp, notifyHelp, withPeopleHelp, withPeopleLocked } from './senderWords';

const CATEGORY_ICONS: Record<Group, LucideIcon> = { people: Users, notifications: Bell, newsletters: Newspaper };

export interface SenderSettingsProps {
  address: string;
  name: string;
  /** The section Local Mail chose for the mail the menu was opened from. */
  automatic: Group;
  store: SenderPrefStore;
  /** Mail providers whose domain is never grouped. */
  sharedProviders?: readonly string[];
  /** The new preferences, and a sentence saying what changed. */
  change: (next: SenderPrefStore, said: string) => void;
}

interface SettingProps { icon: LucideIcon; label: string; help: string; dimmed?: boolean; children: React.ReactNode }

function Setting({ icon: Icon, label, help, dimmed, children }: SettingProps) {
  return (
    <div className={'flex items-center gap-2.5 px-3 py-1.5 ' + (dimmed ? 'opacity-60' : '')}>
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm">{label}</span>
        <span className="block text-xs leading-snug text-muted-foreground">{help}</span>
      </span>
      {children}
    </div>
  );
}

interface Choice { value: string; label: string; help?: string; icon?: LucideIcon; disabled?: boolean; separated?: boolean }
interface PillMenuProps { label: string; value: string; shown: string; set: boolean; choices: Choice[]; choose: (value: string) => void }

// A small pill that names the current choice and opens the others. Tinted once the owner has chosen.
function PillMenu({ label, value, shown, set, choices, choose }: PillMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={label + ': ' + shown}
          className={'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ' +
            (set ? 'bg-accent text-accent-foreground' : 'bg-muted text-foreground')}>
          {shown}<ChevronsUpDown className="h-3 w-3" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {choices.map(choice => (
          <React.Fragment key={choice.value}>
            {choice.separated && <DropdownMenuSeparator />}
            <DropdownMenuItem disabled={choice.disabled} onSelect={() => choose(choice.value)} className="items-start gap-2">
              <Check className={'mt-0.5 h-4 w-4 shrink-0 ' + (choice.value === value ? '' : 'invisible')} aria-hidden />
              {choice.icon && <choice.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
              <span className="min-w-0">
                <span className="block">{choice.label}</span>
                {choice.help && <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">{choice.help}</span>}
              </span>
            </DropdownMenuItem>
          </React.Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const AUTOMATIC = 'automatic';

export function SenderSettings({ address, name, automatic, store, sharedProviders = SHARED_MAIL_PROVIDERS, change }: SenderSettingsProps) {
  const prefs = prefsFor(store, address);
  const category = categoryFor(prefs, automatic);
  const mode = groupModeFor(store, address);
  const domain = groupedDomainFor(store, address) ?? domainOf(address);
  const shared = isSharedProvider(domain, sharedProviders);
  const locked = withPeopleLocked(prefs, automatic);
  const notifying = notifies(prefs, automatic);
  const set = (patch: Parameters<typeof withSender>[2], said: string) => change(withSender(store, address, patch), said);

  const categoryChoices: Choice[] = [
    ...groups.map(group => ({ value: group, label: CATEGORY_LABELS[group], icon: CATEGORY_ICONS[group] })),
    { value: AUTOMATIC, label: 'Automatic', help: 'Let Local Mail decide, mail by mail', icon: RotateCcw, separated: true },
  ];
  const groupChoices: Choice[] = [
    { value: 'off', label: GROUP_LABELS.off },
    { value: 'sender', label: GROUP_LABELS.sender, help: address },
    { value: 'domain', label: GROUP_LABELS.domain, disabled: shared || !domain,
      help: shared ? 'Not for shared mail providers like ' + domain : domain },
  ];

  return (
    <div className="py-1.5">
      <p className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">In the Inbox</p>
      <Setting icon={CATEGORY_ICONS[category]} label="Category" help={prefs.category ? 'Set by you' : 'Automatic'}>
        <PillMenu label="Category" value={prefs.category ?? AUTOMATIC} shown={CATEGORY_LABELS[category]} set={!!prefs.category} choices={categoryChoices}
          choose={value => value === AUTOMATIC ? set({ category: undefined }, name + ' is sorted automatically again')
            : set({ category: value as Group }, name + ' is now in ' + CATEGORY_LABELS[value as Group])} />
      </Setting>
      <Setting icon={Layers} label="Group" help={groupHelp(mode, domain)}>
        <PillMenu label="Group" value={mode} shown={GROUP_LABELS[mode]} set={mode !== 'off'} choices={groupChoices}
          choose={value => change(withGroupMode(store, address, value as GroupMode),
            groupChanged(value as GroupMode, name, domain, mode === 'domain'))} />
      </Setting>
      <Setting icon={Zap} label="Priority" help="Marked, and on top in Focus while unread">
        <Switch aria-label="Priority" checked={!!prefs.priority}
          onCheckedChange={on => set({ priority: on }, on ? name + ' is a priority sender' : name + ' is no longer a priority sender')} />
      </Setting>
      <Setting icon={Users} label="Show with People" help={withPeopleHelp(prefs, automatic)} dimmed={locked}>
        <Switch aria-label="Show with People" disabled={locked} checked={locked || !!prefs.with_people}
          onCheckedChange={on => set({ with_people: on }, on ? name + ' is listed with People in Focus' : name + ' is back under ' + CATEGORY_LABELS[category])} />
      </Setting>
      {SENDER_NOTIFICATIONS && (
        <Setting icon={notifying ? Bell : BellOff} label="Notify me" help={notifyHelp(prefs, automatic)}>
          <Switch aria-label="Notify me" checked={notifying}
            onCheckedChange={on => set({ notify: on }, on ? 'New mail from ' + name + ' will notify you' : 'New mail from ' + name + ' will arrive quietly')} />
        </Setting>
      )}
    </div>
  );
}
