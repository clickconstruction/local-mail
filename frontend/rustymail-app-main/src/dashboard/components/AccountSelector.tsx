// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { useAccount } from '../../contexts/AccountContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { ChevronDown, CircleUserRound, LogOut, Mail, Check, Plus } from 'lucide-react';
import { accountBoxState } from './accountPresence';

interface AccountSelectorProps {
  onManageAccounts?: () => void;
  onAddAccount?: () => void;
  /** The Mac title bar groups session actions in the account menu. */
  onSignOut?: () => void;
}

export function AccountSelector({ onManageAccounts, onAddAccount, onSignOut }: AccountSelectorProps) {
  const { currentAccount, accounts, switchAccount, loading } = useAccount();
  const boxState = accountBoxState(loading, currentAccount !== null);

  if (!onSignOut && boxState === 'loading') {
    return (
      <Button variant="outline" className="h-8" disabled>
        <Mail className="mr-2 h-4 w-4" />
        Loading...
      </Button>
    );
  }

  if (!onSignOut && !currentAccount) {
    return (
      <Button variant="outline" className="h-8" onClick={onAddAccount} disabled={!onAddAccount} data-testid="no-account-button">
        <Plus className="mr-2 h-4 w-4" />
        No account yet
      </Button>
    );
  }

  const accountName = currentAccount?.account_name || currentAccount?.email_address;
  const activeAccounts = accounts.filter((a) => a.is_active);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {onSignOut ? (
          <Button
            variant="ghost"
            className="mac-account"
            title={currentAccount?.email_address || 'Accounts'}
            aria-label={accountName ? `Accounts, current account ${accountName}` : 'Accounts'}
          >
            {currentAccount ? (
              <>
                <span className="truncate">{accountName}</span>
                <ChevronDown aria-hidden="true" />
              </>
            ) : (
              <CircleUserRound aria-hidden="true" />
            )}
          </Button>
        ) : (
          <Button variant="outline" className="h-8 min-w-[160px] max-w-[300px] shrink justify-between" title={currentAccount?.account_name}>
            <div className="flex items-center min-w-0">
              <Mail className="mr-2 h-4 w-4 shrink-0" />
              <span className="truncate">{accountName}</span>
            </div>
            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[250px] max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto">
        <DropdownMenuLabel>Email Accounts</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {loading && !accounts.length && <DropdownMenuItem disabled>Loading…</DropdownMenuItem>}
        {accounts.length > 0 && activeAccounts.length === 0 && (
          <DropdownMenuItem disabled>No active accounts</DropdownMenuItem>
        )}
        {activeAccounts.map((account) => (
          <DropdownMenuItem
            key={account.id}
            onClick={() => switchAccount(account.id)}
            className="cursor-pointer"
          >
            <div className="flex items-center justify-between w-full">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium truncate">{account.account_name || account.email_address}</span>
                  {account.is_default && (
                    <Badge variant="secondary" className="text-xs">
                      Default
                    </Badge>
                  )}
                </div>
                <span className="text-xs text-muted-foreground truncate block">
                  {account.email_address}
                </span>
              </div>
              {currentAccount?.id === account.id && (
                <Check className="ml-2 h-4 w-4 text-primary" />
              )}
            </div>
          </DropdownMenuItem>
        ))}
        {onSignOut && (
          <>
            {accounts.length > 0 && <DropdownMenuSeparator />}
            {onManageAccounts && (
              <DropdownMenuItem onSelect={onManageAccounts}>
                <Mail className="mr-2 h-4 w-4" />Manage Accounts
              </DropdownMenuItem>
            )}
            {onAddAccount && (
              <DropdownMenuItem onSelect={onAddAccount} disabled={loading}>
                <Plus className="mr-2 h-4 w-4" /> Add Account
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={onSignOut}>
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
