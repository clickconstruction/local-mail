// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// The standalone dashboard uses equal-width tabs. The workbench has a compact toolbar.

import React from 'react';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { mailActions } from '../nativeToolActions';
import { sharing } from '../accountSharing';
import { toast } from '@/hooks/use-toast';
import { DeliveryServer } from '../scheduling/DeliveryServer';
import { Plus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DEVELOPER_TABS, type DashboardTab } from './dashboardLayout';

// Tailwind only ships class names it can read whole, so each count is spelled out.
const GRID_COLUMNS: Record<number, string> = {
  5: 'grid-cols-5',
  6: 'grid-cols-6',
};

interface DashboardTabListProps {
  tabs: DashboardTab[];
}

const DashboardTabList: React.FC<DashboardTabListProps> = ({ tabs }) => (
  <TabsList className={`grid w-full max-w-3xl ${GRID_COLUMNS[tabs.length]} mb-4`}>
    {tabs.map((tab) => (
      <TabsTrigger key={tab.value} value={tab.value}>
        {tab.label}
      </TabsTrigger>
    ))}
  </TabsList>
);

// Keep actions outside the tablist so the arrow keys only cycle through tabs.
export function DeveloperToolbar({ onAddAccount, account }: { onAddAccount?: () => void; account?: string }) {
  return (
    <div className="mb-2 flex h-9 shrink-0 items-center justify-between gap-2 border-b">
      <TabsList
        aria-label="Developer"
        className="h-full min-w-0 justify-start gap-1 overflow-x-auto rounded-none bg-transparent p-0"
      >
        {DEVELOPER_TABS.map((tab) => (
          <TabsTrigger
            key={tab.value}
            value={tab.value}
            className="relative h-full shrink-0 rounded-none px-2.5 py-0 text-[13px] transition-colors
              hover:text-foreground focus-visible:ring-inset focus-visible:ring-offset-0
              data-[state=active]:bg-transparent data-[state=active]:shadow-none
              after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full
              data-[state=active]:after:bg-primary"
          >
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {onAddAccount && account && <DeliveryServer key={account} account={account} />}
      {onAddAccount && mailActions() && (
        <Button className="ml-auto h-7 shrink-0 gap-1 px-2 text-[13px]" size="sm" variant="ghost"
          onClick={() => void sharing({ op: 'accountSharing', action: 'settings' }).catch(() =>
            toast({ title: 'Open Settings → Sharing in Local Mail.' }))}>
          <Users aria-hidden="true" />Sharing
        </Button>
      )}
      {onAddAccount && (
        <Button
          size="sm"
          className="h-7 shrink-0 gap-1 px-2.5 text-[13px] max-sm:px-1.5"
          onClick={onAddAccount}
          aria-label="Add Account"
          title="Add Account"
        >
          <Plus aria-hidden="true" />
          <span className="hidden sm:inline">Add Account</span>
        </Button>
      )}
    </div>
  );
}

export default DashboardTabList;
