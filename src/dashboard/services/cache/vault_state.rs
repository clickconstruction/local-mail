// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! What account sync keeps on this computer (see migrations 027 and 028).

use super::*;

const READ_STATE: &str =
    "SELECT vault_key, token, is_on, revision, known_accounts, registrations, \
     synced_at, last_error FROM vault_state WHERE id = 1";
/// Every write makes the one row if it is not there yet.
const MAKE_ROW: &str = "INSERT OR IGNORE INTO vault_state (id) VALUES (1)";

#[derive(Debug, Clone, Default)]
pub struct StoredVaultState {
    /// As stored: encrypted when the server has an encryption key.
    pub vault_key: Option<String>,
    /// This computer's vault token, as stored: encrypted the same way.
    pub token: Option<String>,
    pub is_on: bool,
    pub revision: i64,
    pub known_accounts: String,
    pub registrations: Option<String>,
    pub synced_at: Option<DateTime<Utc>>,
    pub last_error: Option<String>,
}

impl CacheService {
    fn vault_pool(&self) -> Result<&SqlitePool, CacheError> {
        self.db_pool.as_ref().ok_or(CacheError::NotInitialized)
    }

    pub async fn vault_state(&self) -> Result<StoredVaultState, CacheError> {
        let row = sqlx::query(READ_STATE)
            .fetch_optional(self.vault_pool()?)
            .await?;
        Ok(
            row.map_or_else(StoredVaultState::default, |row| StoredVaultState {
                vault_key: row.get("vault_key"),
                token: row.get("token"),
                is_on: row.get("is_on"),
                revision: row.get("revision"),
                known_accounts: row.get("known_accounts"),
                registrations: row.get("registrations"),
                synced_at: row.get("synced_at"),
                last_error: row.get("last_error"),
            }),
        )
    }

    /// Keeps the vault key, or forgets it when given none.
    pub async fn save_vault_key(&self, stored_key: Option<&str>) -> Result<(), CacheError> {
        let pool = self.vault_pool()?;
        sqlx::query(MAKE_ROW).execute(pool).await?;
        sqlx::query("UPDATE vault_state SET vault_key = ? WHERE id = 1")
            .bind(stored_key)
            .execute(pool)
            .await?;
        Ok(())
    }

    /// Keeps this computer's vault token, or forgets it when given none.
    pub async fn save_vault_token(&self, stored_token: Option<&str>) -> Result<(), CacheError> {
        let pool = self.vault_pool()?;
        sqlx::query(MAKE_ROW).execute(pool).await?;
        sqlx::query("UPDATE vault_state SET token = ? WHERE id = 1")
            .bind(stored_token)
            .execute(pool)
            .await?;
        Ok(())
    }

    /// Turns syncing on its own on or off.
    pub async fn turn_vault(&self, on: bool) -> Result<(), CacheError> {
        let pool = self.vault_pool()?;
        sqlx::query(MAKE_ROW).execute(pool).await?;
        sqlx::query("UPDATE vault_state SET is_on = ? WHERE id = 1")
            .bind(on)
            .execute(pool)
            .await?;
        Ok(())
    }

    /// Notes what this computer now knows of each account, after a file import.
    pub async fn note_vault_known(&self, known_accounts: &str) -> Result<(), CacheError> {
        let pool = self.vault_pool()?;
        sqlx::query(MAKE_ROW).execute(pool).await?;
        sqlx::query("UPDATE vault_state SET known_accounts = ? WHERE id = 1")
            .bind(known_accounts)
            .execute(pool)
            .await?;
        Ok(())
    }

    /// Notes a finished sync: the revision seen and what is known of each account.
    pub async fn note_vault_synced(
        &self,
        revision: i64,
        known_accounts: &str,
    ) -> Result<(), CacheError> {
        let pool = self.vault_pool()?;
        sqlx::query(MAKE_ROW).execute(pool).await?;
        sqlx::query(
            "UPDATE vault_state SET revision = ?, known_accounts = ?, synced_at = ?, \
             last_error = NULL WHERE id = 1",
        )
        .bind(revision)
        .bind(known_accounts)
        .bind(Utc::now())
        .execute(pool)
        .await?;
        Ok(())
    }

    /// Notes why a sync failed, or clears the note.
    pub async fn note_vault_error(&self, error: Option<&str>) -> Result<(), CacheError> {
        let pool = self.vault_pool()?;
        sqlx::query(MAKE_ROW).execute(pool).await?;
        sqlx::query("UPDATE vault_state SET last_error = ? WHERE id = 1")
            .bind(error)
            .execute(pool)
            .await?;
        Ok(())
    }

    /// Keeps the sign-in registrations that arrived by sync (encrypted JSON).
    pub async fn save_vault_registrations(&self, stored: &str) -> Result<(), CacheError> {
        let pool = self.vault_pool()?;
        sqlx::query(MAKE_ROW).execute(pool).await?;
        sqlx::query("UPDATE vault_state SET registrations = ? WHERE id = 1")
            .bind(stored)
            .execute(pool)
            .await?;
        Ok(())
    }
}
