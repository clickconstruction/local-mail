// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Folder listings, live and cached.

use super::*;
use crate::dashboard::services::cache::CachedFolder;
use crate::dashboard::services::snooze::is_snooze_folder;
use chrono::Utc;

pub async fn list_folders(
    state: Data<DashboardState>,
    query: web::Query<EmailQueryParams>,
) -> Result<impl Responder, ApiError> {
    // Get account ID from query parameters or use default
    let account_id = match query.account_id.as_ref() {
        Some(id) => id.clone(),
        None => {
            // Get default account if no account_id provided
            let account_service = state.account_service.lock().await;
            match account_service.get_default_account().await {
                Ok(Some(account)) => account.email_address,
                Ok(None) => {
                    return Err(ApiError::NotFound(
                        "No default account configured".to_string(),
                    ))
                }
                Err(e) => {
                    return Err(ApiError::InternalError(format!(
                        "Failed to get default account: {}",
                        e
                    )))
                }
            }
        }
    };

    info!("Listing folders for account: {}", account_id);

    // List folders for the account
    match state
        .email_service
        .list_folders_for_account(&account_id)
        .await
    {
        Ok(folders) => {
            info!("Found {} folders for account {}", folders.len(), account_id);
            Ok(HttpResponse::Ok().json(serde_json::json!({
                "account_id": account_id,
                "folders": folders
            })))
        }
        Err(e) => {
            error!("Failed to list folders for account {}: {}", account_id, e);
            Err(ApiError::InternalError(format!(
                "Failed to list folders: {}",
                e
            )))
        }
    }
}

/// List folders from the local cache database (no IMAP connection needed)
/// The Inbox's unread count as the Inbox shows it: mail that is snoozed is not
/// counted until it is back, and mail that came back is counted until it is opened.
async fn count_inbox_without_snoozed(
    state: &DashboardState,
    account_id: &str,
    folders: &mut [CachedFolder],
) {
    let cache = &state.cache_service;
    if let Err(e) = cache.settle_snoozes(Utc::now()).await {
        warn!("Could not settle snoozes for {}: {}", account_id, e);
    }
    let Ok(snoozed) = cache.snooze_unseen(account_id).await else {
        return;
    };
    for folder in folders.iter_mut().filter(|f| is_snooze_folder(&f.name)) {
        folder.unseen_messages = snoozed.apply(folder.unseen_messages);
    }
}

pub async fn list_cached_folders(
    state: Data<DashboardState>,
    query: web::Query<EmailQueryParams>,
) -> Result<impl Responder, ApiError> {
    let account_id = match query.account_id.as_ref() {
        Some(id) => id.clone(),
        None => {
            let account_service = state.account_service.lock().await;
            match account_service.get_default_account().await {
                Ok(Some(account)) => account.email_address,
                Ok(None) => {
                    return Err(ApiError::NotFound(
                        "No default account configured".to_string(),
                    ))
                }
                Err(e) => {
                    return Err(ApiError::InternalError(format!(
                        "Failed to get default account: {}",
                        e
                    )))
                }
            }
        }
    };

    info!("Listing cached folders for account: {}", account_id);

    match state
        .cache_service
        .get_all_cached_folders_for_account(&account_id)
        .await
    {
        Ok(mut folders) => {
            count_inbox_without_snoozed(&state, &account_id, &mut folders).await;
            let folder_names: Vec<&str> = folders.iter().map(|f| f.name.as_str()).collect();
            info!(
                "Found {} cached folders for account {}",
                folders.len(),
                account_id
            );
            Ok(HttpResponse::Ok().json(serde_json::json!({
                "account_id": account_id,
                "folders": folder_names,
                "folder_details": folders,
            })))
        }
        Err(e) => {
            error!(
                "Failed to list cached folders for account {}: {}",
                account_id, e
            );
            Err(ApiError::InternalError(format!(
                "Failed to list cached folders: {}",
                e
            )))
        }
    }
}
