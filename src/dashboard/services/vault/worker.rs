// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Syncs accounts on its own while account sync is turned on.

use super::remote;
use super::sync::Desk;
use crate::dashboard::services::account::AccountService;
use crate::dashboard::services::cache::CacheService;
use log::{info, warn};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Mutex as TokioMutex;

const SYNC_MINUTES_VAR: &str = "VAULT_SYNC_MINUTES";
const DEFAULT_SYNC_MINUTES: u64 = 15;
const SECONDS_PER_MINUTE: u64 = 60;

fn sync_period() -> Duration {
    let minutes = std::env::var(SYNC_MINUTES_VAR)
        .ok()
        .and_then(|minutes| minutes.parse::<u64>().ok())
        .filter(|minutes| *minutes > 0)
        .unwrap_or(DEFAULT_SYNC_MINUTES);
    Duration::from_secs(minutes * SECONDS_PER_MINUTE)
}

/// One sync, if account sync is on and this computer can reach its vault.
pub async fn sync_if_on(cache: &CacheService, accounts: &TokioMutex<AccountService>) {
    match cache.vault_state().await {
        Ok(state) if state.is_on => {}
        Ok(_) => return,
        Err(e) => return warn!("Account sync could not read its state: {}", e),
    }
    let desk = Desk::new(cache, accounts);
    let outcome = match remote::connected(cache, &desk.encryption).await {
        Ok(vault) => desk.sync(&vault, false).await,
        Err(e) => Err(e),
    };
    match outcome {
        Ok(report) => info!(
            "Account sync: {} added, {} updated, {} removed, revision {}",
            report.added.len(),
            report.updated.len(),
            report.removed.len(),
            report.revision
        ),
        Err(e) => warn!("Account sync failed: {}", e),
    }
}

/// Starts syncing as the server starts, then every so often.
pub fn start(cache: Arc<CacheService>, accounts: Arc<TokioMutex<AccountService>>) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(sync_period());
        loop {
            ticker.tick().await;
            sync_if_on(&cache, &accounts).await;
        }
    });
}
