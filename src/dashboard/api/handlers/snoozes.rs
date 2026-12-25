// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Snooze: what is put away until later, and the five things that can be done to a snooze.

use super::*;
use crate::dashboard::services::snooze::{self, SnoozeError, SNOOZE_FOLDER};
use chrono::{DateTime, Utc};

impl From<SnoozeError> for ApiError {
    fn from(error: SnoozeError) -> Self {
        match error {
            SnoozeError::Invalid(message) => ApiError::BadRequest(message),
            SnoozeError::NotFound(message) => ApiError::NotFound(message),
            SnoozeError::Cache(e) => ApiError::InternalError(e.to_string()),
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct SnoozedParams {
    account_id: String,
}

#[derive(Debug, Deserialize)]
pub struct SnoozeRequest {
    account_id: String,
    folder: Option<String>,
    uid: u32,
    /// RFC 3339.
    wake_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct SnoozeChange {
    /// RFC 3339.
    wake_at: DateTime<Utc>,
}

/// GET /snoozes — the account's snoozes and the mail that is asleep. Wake-ups that
/// are due are settled by asking.
pub async fn get_snoozed(
    state: Data<DashboardState>,
    query: web::Query<SnoozedParams>,
) -> Result<impl Responder, ApiError> {
    let account_id = validate_account_exists(&query.account_id, &state).await?;
    let snoozed = snooze::snoozed(&state.cache_service, &account_id, Utc::now()).await?;
    Ok(HttpResponse::Ok().json(snoozed))
}

/// POST /snoozes — puts an Inbox mail away until a time.
pub async fn snooze_mail(
    state: Data<DashboardState>,
    body: web::Json<SnoozeRequest>,
) -> Result<impl Responder, ApiError> {
    let request = body.into_inner();
    let account_id = validate_account_exists(&request.account_id, &state).await?;
    let made = snooze::snooze_mail(
        &state.cache_service,
        &account_id,
        request.folder.as_deref().unwrap_or(SNOOZE_FOLDER),
        request.uid,
        request.wake_at,
        Utc::now(),
    )
    .await?;
    Ok(HttpResponse::Ok().json(serde_json::json!({ "snooze": made })))
}

/// PATCH /snoozes/{id} — another time for a mail that is still asleep.
pub async fn change_snooze(
    state: Data<DashboardState>,
    id: web::Path<i64>,
    body: web::Json<SnoozeChange>,
) -> Result<impl Responder, ApiError> {
    let changed = snooze::change_snooze(
        &state.cache_service,
        id.into_inner(),
        body.wake_at,
        Utc::now(),
    )
    .await?;
    Ok(HttpResponse::Ok().json(serde_json::json!({ "snooze": changed })))
}

/// DELETE /snoozes/{id} — the undo: as if the mail had never been snoozed.
pub async fn cancel_snooze(
    state: Data<DashboardState>,
    id: web::Path<i64>,
) -> Result<impl Responder, ApiError> {
    snooze::cancel_snooze(&state.cache_service, id.into_inner()).await?;
    Ok(HttpResponse::Ok().json(serde_json::json!({})))
}

/// POST /snoozes/{id}/wake — back to the top of the Inbox now.
pub async fn wake_snooze(
    state: Data<DashboardState>,
    id: web::Path<i64>,
) -> Result<impl Responder, ApiError> {
    let woken = snooze::wake_now(&state.cache_service, id.into_inner(), Utc::now()).await?;
    Ok(HttpResponse::Ok().json(serde_json::json!({ "snooze": woken })))
}

/// POST /snoozes/{id}/seen — the owner opened the mail since it came back.
pub async fn mark_snooze_seen(
    state: Data<DashboardState>,
    id: web::Path<i64>,
) -> Result<impl Responder, ApiError> {
    state
        .cache_service
        .mark_snooze_seen(id.into_inner())
        .await
        .map_err(|e| ApiError::InternalError(e.to_string()))?;
    Ok(HttpResponse::Ok().json(serde_json::json!({})))
}
