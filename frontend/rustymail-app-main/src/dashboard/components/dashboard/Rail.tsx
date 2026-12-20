// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The rail down the left side of the workbench layout: the screens for working
// through mail, followed by connections and developer tools.

import { Portal } from '@radix-ui/react-tooltip';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useSuggestedMoves } from '../nativeToolActions';
import React from 'react';
import { Cable, Hourglass, Inbox, ListChecks, Mail, Search, Wrench, type LucideIcon } from 'lucide-react';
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
  syncRef: React.Ref<HTMLDivElement>;
  activeTab: string;
  onTabChosen: (tab: string) => void;
}

const RailButton: React.FC<{ badge?: number; label: string; icon: LucideIcon; isActive: boolean; onClick: () => void }> = ({
  label,
  badge = 0,
  icon: Icon,
  isActive,
  onClick,
}) => (
  <Tooltip delayDuration={250}>
    <TooltipTrigger asChild>
      <button
        type="button"
        onClick={onClick}
        aria-current={isActive ? 'page' : undefined}
        className={`relative grid h-9 w-full shrink-0 place-items-center rounded-md transition-colors focus-visible:outline-primary ${
          isActive ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
        }`}
      >
        <Icon size={19} aria-hidden />
        <span className="sr-only">{label}</span>
        {badge > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1 text-[10px] leading-[14px] text-primary-foreground"
          aria-label={`${badge} suggested inbox moves`}>{badge > 99 ? '99+' : badge}</span>}
      </button>
    </TooltipTrigger>
    <Portal>
      <TooltipContent side="right" sideOffset={8} className="px-2 py-1 text-xs">
        {label}{badge > 0 && ` · ${badge} suggested inbox moves`}
      </TooltipContent>
    </Portal>
  </Tooltip>
);

const Rail: React.FC<RailProps> = ({ activeTab, onTabChosen, syncRef }) => {
  const count = useSuggestedMoves();
  return (
    <nav
      className="flex w-11 shrink-0 flex-col gap-1 overflow-y-auto border-r border-border bg-white/50 px-1 py-1.5 dark:bg-black/20"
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
        />
      ))}
      <div className="mt-auto shrink-0 space-y-1 border-t pt-2">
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
        <div ref={syncRef} className="empty:hidden" />
      </div>
    </nav>
  );
};

export default Rail;
