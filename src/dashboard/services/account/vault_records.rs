// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Account records as account sync reads and writes them: whole, with their
//! passwords and sign-in tokens, for the encrypted bundle only.

use super::*;

impl AccountService {
    /// Every account as it is kept, secrets included.
    pub async fn stored_accounts(&self) -> Result<Vec<StoredAccount>, AccountError> {
        Ok(self.account_store.list_accounts().await?)
    }

    /// The address of the default account, if one is set.
    pub async fn default_account_address(&self) -> Result<Option<String>, AccountError> {
        Ok(self.account_store.load_config().await?.default_account_id)
    }

    /// Keeps an account that arrived by sync: added if it is new here, else replaced.
    pub async fn adopt_stored(&self, account: StoredAccount) -> Result<(), AccountError> {
        let address = account.email_address.clone();
        let is_here = self
            .account_store
            .list_accounts()
            .await?
            .iter()
            .any(|kept| kept.email_address == address);
        if is_here {
            self.account_store.update_account(account).await?;
        } else {
            self.account_store.add_account(account).await?;
        }
        info!("Account sync kept account: {}", address);
        // The mail sync program reads accounts from the database.
        if let Err(e) = self.sync_accounts_to_db().await {
            warn!("Failed to sync a synced account to the database: {}", e);
        }
        Ok(())
    }
}
