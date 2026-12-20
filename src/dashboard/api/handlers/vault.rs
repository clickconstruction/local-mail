// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Account sync: the recovery key, the encrypted file, and keeping this
//! computer's mail accounts in step with the owner's others through the vault
//! at Todo Tooling. No route here gives back a password or a sign-in token; the
//! recovery key is the one secret shown, to the person it belongs to.

use super::*;
use crate::dashboard::services::vault::remote::{self, TodoToolingApi, TodoToolingVault};
use crate::dashboard::services::vault::sync::{computer_name, Desk};
use crate::dashboard::services::vault::{sign_in, VaultError};

const EXPORT_FILE_NAME: &str = "local-mail-accounts.lmvault";

impl From<VaultError> for ApiError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Unreachable(_) => ApiError::ServiceUnavailable(error.to_string()),
            VaultError::Cache(_) | VaultError::Json(_) => {
                ApiError::InternalError(error.to_string())
            }
            _ => ApiError::BadRequest(error.to_string()),
        }
    }
}

fn desk(state: &Data<DashboardState>) -> Desk<'_> {
    Desk::new(&state.cache_service, &state.account_service)
}

/// The vault this computer is connected to, or none when it has no token yet.
async fn vault_if_connected(desk: &Desk<'_>) -> Result<Option<TodoToolingVault>, VaultError> {
    match remote::connected(desk.cache, &desk.encryption).await {
        Ok(vault) => Ok(Some(vault)),
        Err(VaultError::NotConnected) => Ok(None),
        Err(other) => Err(other),
    }
}

async fn status_view(desk: &Desk<'_>) -> Result<HttpResponse, ApiError> {
    let is_signed_in = remote::kept_token(desk.cache, &desk.encryption)
        .await
        .is_some();
    Ok(HttpResponse::Ok().json(desk.status(is_signed_in).await?))
}

/// GET /vault — how account sync stands on this computer.
pub async fn get_vault(state: Data<DashboardState>) -> Result<impl Responder, ApiError> {
    status_view(&desk(&state)).await
}

/// POST /vault/key — the recovery key: this computer's, or a new one.
pub async fn show_recovery_key(state: Data<DashboardState>) -> Result<impl Responder, ApiError> {
    let desk = desk(&state);
    let vault = vault_if_connected(&desk).await?;
    let recovery_key = desk
        .recovery_key(
            vault
                .as_ref()
                .map(|vault| vault as &dyn remote::VaultRemote),
        )
        .await?;
    Ok(HttpResponse::Ok().json(serde_json::json!({ "recovery_key": recovery_key })))
}

#[derive(Deserialize)]
pub struct RecoveryKeyRequest {
    recovery_key: String,
}

/// PUT /vault/key — takes the recovery key from another computer.
pub async fn enter_recovery_key(
    state: Data<DashboardState>,
    body: web::Json<RecoveryKeyRequest>,
) -> Result<impl Responder, ApiError> {
    let desk = desk(&state);
    let vault = vault_if_connected(&desk).await?;
    desk.enter_recovery_key(
        vault
            .as_ref()
            .map(|vault| vault as &dyn remote::VaultRemote),
        &body.recovery_key,
    )
    .await?;
    status_view(&desk).await
}

/// GET /vault/export — every account here as one encrypted file.
pub async fn export_vault(state: Data<DashboardState>) -> Result<impl Responder, ApiError> {
    let sealed = desk(&state).export().await?;
    Ok(HttpResponse::Ok()
        .content_type("text/plain; charset=utf-8")
        .insert_header((
            "Content-Disposition",
            format!("attachment; filename=\"{EXPORT_FILE_NAME}\""),
        ))
        .body(sealed))
}

#[derive(Deserialize)]
pub struct ImportRequest {
    bundle: String,
}

/// POST /vault/import — takes in the accounts from an exported file.
pub async fn import_vault(
    state: Data<DashboardState>,
    body: web::Json<ImportRequest>,
) -> Result<impl Responder, ApiError> {
    Ok(HttpResponse::Ok().json(desk(&state).import(&body.bundle).await?))
}

#[derive(Deserialize)]
pub struct SignInRequest {
    email: String,
    password: String,
}

/// POST /vault/sign-in — signs in to Todo Tooling once to make this computer its
/// own token. The password is passed on and not kept.
pub async fn sign_in_to_todo_tooling(
    state: Data<DashboardState>,
    body: web::Json<SignInRequest>,
) -> Result<impl Responder, ApiError> {
    let desk = desk(&state);
    let api = TodoToolingApi::from_env()?;
    let token = sign_in::make_token(&api, &body.email, &body.password, &computer_name()).await?;
    remote::keep_token(desk.cache, &desk.encryption, &token).await?;
    status_view(&desk).await
}

/// DELETE /vault/sign-in — signs this computer out of account sync. Its token
/// is handed back to Todo Tooling if that can be reached, and forgotten here
/// either way; syncing on its own is turned off. Accounts and the vault stay.
pub async fn sign_out_of_todo_tooling(
    state: Data<DashboardState>,
) -> Result<impl Responder, ApiError> {
    let desk = desk(&state);
    if let Some(vault) = vault_if_connected(&desk).await? {
        if let Err(error) = vault.sign_out().await {
            log::warn!("Account sync: the token could not be handed back: {error}");
        }
    }
    desk.cache
        .save_vault_token(None)
        .await
        .map_err(VaultError::from)?;
    desk.cache
        .turn_vault(false)
        .await
        .map_err(VaultError::from)?;
    status_view(&desk).await
}

#[derive(Deserialize)]
pub struct VaultSwitchRequest {
    enabled: bool,
}

/// PUT /vault/enabled — turns syncing on its own on or off.
pub async fn switch_vault(
    state: Data<DashboardState>,
    body: web::Json<VaultSwitchRequest>,
) -> Result<impl Responder, ApiError> {
    let desk = desk(&state);
    desk.cache
        .turn_vault(body.enabled)
        .await
        .map_err(VaultError::from)?;
    status_view(&desk).await
}

#[derive(Deserialize, Default)]
pub struct SyncRequest {
    /// Put this computer's sign-ins in the vault even if its copies are fresh.
    #[serde(default)]
    send_sign_ins: bool,
}

/// POST /vault/sync — brings this computer and the vault into step now.
pub async fn sync_vault(
    state: Data<DashboardState>,
    body: Option<web::Json<SyncRequest>>,
) -> Result<impl Responder, ApiError> {
    let desk = desk(&state);
    let vault = remote::connected(desk.cache, &desk.encryption).await?;
    let send_sign_ins = body.is_some_and(|body| body.send_sign_ins);
    Ok(HttpResponse::Ok().json(desk.sync(&vault, send_sign_ins).await?))
}

#[derive(Deserialize)]
pub struct ForgetRequest {
    email_address: String,
}

/// POST /vault/forget — removes an account from every computer that syncs.
pub async fn forget_vault_account(
    state: Data<DashboardState>,
    body: web::Json<ForgetRequest>,
) -> Result<impl Responder, ApiError> {
    let desk = desk(&state);
    let vault = remote::connected(desk.cache, &desk.encryption).await?;
    desk.forget_everywhere(&vault, &body.email_address).await?;
    Ok(HttpResponse::Ok().json(desk.sync(&vault, false).await?))
}

/// DELETE /vault/remote — deletes the vault at Todo Tooling. Accounts stay here.
pub async fn delete_remote_vault(state: Data<DashboardState>) -> Result<impl Responder, ApiError> {
    let desk = desk(&state);
    let vault = remote::connected(desk.cache, &desk.encryption).await?;
    desk.delete_vault(&vault).await?;
    status_view(&desk).await
}
