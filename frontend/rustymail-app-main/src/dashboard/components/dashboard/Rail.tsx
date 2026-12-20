// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The rail down the left side of the workbench layout: the screens for working
// through mail, and at the bottom the way into the server's own screens.

import { useSuggestedMoves } from '../nativeToolActions';
import React from 'react';
import { Cable, ChevronLeft, ChevronRight, Hourglass, Inbox, ListChecks, Mail, Search, Wrench, type LucideIcon } from 'lucide-react';
import {
  CONNECT,
  DEVELOPER_TABS,
  EMAIL_TAB,
  PROCESS_TAB,
  RAIL_TABS,
  SEARCH_TAB,
  TASKS_TAB,
  WAITING_TAB,
  isDeveloperTab,
} from './dashboardLayout';

const ICONS: Record<string, LucideIcon> = {
  [PROCESS_TAB]: Inbox,
  [EMAIL_TAB]: Mail,
  [SEARCH_TAB]: Search,
  [WAITING_TAB]: Hourglass,
  [TASKS_TAB]: ListChecks,
};

interface RailProps {
  activeTab: string;
  onTabChosen: (tab: string) => void;
  /** Whether the folders beside the mail list are showing. Pressing Mail while on Mail hides and shows them. */
  foldersOpen?: boolean;
}

const RailButton: React.FC<{
  badge?: number; label: string; icon: LucideIcon; isActive: boolean; onClick: () => void;
  // Set on a screen's own button when pressing it again hides and shows a pane.
  paneOpen?: boolean; paneName?: string;
}> = ({
  label,
  badge = 0,
  icon: Icon,
  isActive,
  onClick,
  paneOpen,
  paneName,
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-current={isActive ? 'page' : undefined}
    aria-expanded={paneOpen}
    title={paneOpen === undefined ? undefined : `${paneOpen ? 'Hide' : 'Show'} ${paneName}`}
    className={`relative flex w-full flex-col items-center gap-1 rounded-md px-1 py-2 text-[11px] transition-colors ${
      isActive ? 'bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
    }`}
  >
    <span className="relative">
      <Icon className="h-5 w-5" />
      {badge > 0 && <span className="absolute -top-1 left-3 rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground"
        aria-label={`${badge} suggested inbox moves`}>{badge > 99 ? '99+' : badge}</span>}
    </span>
    {label}
    {paneOpen !== undefined && (paneOpen
      ? <ChevronLeft aria-hidden className="absolute right-0.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
      : <ChevronRight aria-hidden className="absolute right-0.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />)}
  </button>
);

const Rail: React.FC<RailProps> = ({ activeTab, onTabChosen, foldersOpen }) => {
  const count = useSuggestedMoves();
  return (
  <nav
    className="flex w-[4.5rem] shrink-0 flex-col gap-1 border-r border-border bg-white/50 p-2 dark:bg-black/20"
    aria-label="Screens"
    data-testid="rail"
  >
    {RAIL_TABS.map((tab) => (
      <RailButton
        key={tab.value}
        badge={tab.value === PROCESS_TAB ? count : 0}
        label={tab.label}
        icon={ICONS[tab.value]}
        isActive={activeTab === tab.value}
        onClick={() => onTabChosen(tab.value)}
        paneOpen={tab.value === EMAIL_TAB && activeTab === EMAIL_TAB ? foldersOpen : undefined}
        paneName="folders"
      />
    ))}
    <div className="mt-auto space-y-1">
      <RailButton
        label={CONNECT.label}
        icon={Cable}
        isActive={activeTab === CONNECT.value}
        onClick={() => onTabChosen(CONNECT.value)}
      />
      <RailButton
        label="Developer"
        icon={Wrench}
        isActive={isDeveloperTab(activeTab)}
        onClick={() => onTabChosen(DEVELOPER_TABS[0].value)}
      />
    </div>
  </nav>
  );
};

export default Rail;
