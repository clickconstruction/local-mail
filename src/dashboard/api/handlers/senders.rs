// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Sender controls: what the owner decided about a sender's mail in the Inbox.

use super::*;
use crate::dashboard::services::cache::focus::{classify, Group};
use crate::dashboard::services::cache::sender_prefs::SenderPrefChanges;
use crate::dashboard::services::cache::CacheError;
use std::collections::HashMap;

#[derive(Deserialize)]
pub struct SenderAccountQuery {
    account_id: String,
}

/// GET /senders/preferences — every sender the owner adjusted in this account.
pub async fn get_sender_preferences(
    state: Data<DashboardState>,
    query: web::Query<SenderAccountQuery>,
) -> Result<impl Responder, ApiError> {
    validate_account_exists(&query.account_id, &state).await?;
    let store = state
        .cache_service
        .sender_prefs(&query.account_id)
        .await
        .map_err(|_| ApiError::InternalError("Sender settings are unavailable".into()))?;
    Ok(HttpResponse::Ok()
        .insert_header(("Cache-Control", "no-store"))
        .json(store))
}

/// POST /senders/preferences — makes the given changes together and answers the
/// settings as they now are. No mail moves.
pub async fn change_sender_preferences(
    state: Data<DashboardState>,
    changes: web::Json<SenderPrefChanges>,
) -> Result<impl Responder, ApiError> {
    validate_account_exists(&changes.account_id, &state).await?;
    match state.cache_service.change_sender_prefs(&changes).await {
        Ok(store) => Ok(HttpResponse::Ok().json(store)),
        Err(CacheError::OperationFailed(why)) => Err(ApiError::BadRequest(why)),
        Err(_) => Err(ApiError::InternalError(
            "Sender settings could not be saved".into(),
        )),
    }
}

#[derive(Deserialize)]
pub struct SenderRulesImport {
    account_id: String,
    /// The browser's saved choices: a hash of account and sender, and a category.
    rules: HashMap<String, Group>,
}

/// POST /senders/preferences/import — takes over the categories an earlier version
/// kept in the browser. Answers the hashes it matched, and the settings as they now are.
pub async fn import_sender_rules(
    state: Data<DashboardState>,
    request: web::Json<SenderRulesImport>,
) -> Result<impl Responder, ApiError> {
    validate_account_exists(&request.account_id, &state).await?;
    let unavailable = |_| ApiError::InternalError("Saved sender choices could not be read".into());
    let imported = state
        .cache_service
        .import_sender_rules(&request.account_id, &request.rules)
        .await
        .map_err(unavailable)?;
    let store = state
        .cache_service
        .sender_prefs(&request.account_id)
        .await
        .map_err(unavailable)?;
    Ok(HttpResponse::Ok().json(serde_json::json!({ "imported": imported, "store": store })))
}

#[derive(Deserialize)]
pub struct MailToSort {
    #[serde(default)]
    address: String,
    #[serde(default)]
    subject: String,
    #[serde(default)]
    is_reply: bool,
}

/// POST /senders/automatic — the category Local Mail chooses for a mail whose sender
/// has none set. Read-only. The request body keeps the address and subject out of URLs.
pub async fn automatic_category(mail: web::Json<MailToSort>) -> impl Responder {
    let automatic = classify(
        &mail.address.trim().to_lowercase(),
        &mail.subject,
        mail.is_reply,
    );
    HttpResponse::Ok().json(serde_json::json!({ "automatic": automatic }))
}
