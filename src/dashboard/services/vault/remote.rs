// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Where the encrypted bundle is kept between computers: Todo Tooling's database,
//! reached through three functions that take this computer's Todo Tooling token.
//! Each write names the revision it replaces, so two computers writing at once
//! can not silently overwrite each other.

use super::VaultError;
use crate::dashboard::services::cache::CacheService;
use crate::dashboard::services::encryption::CredentialEncryption;
use crate::dashboard::services::todo_mirror::http_board::is_safe_address;
use async_trait::async_trait;
use reqwest::{Method, RequestBuilder};
use serde_json::{json, Value};
use std::time::Duration;

/// Todo Tooling's database address and the public key its own web app is served with.
const API_URL_VAR: &str = "TODO_TOOLING_API_URL";
const API_KEY_VAR: &str = "TODO_TOOLING_API_KEY";
const DEFAULT_API_URL: &str = "https://cgssdelgtxlrfgozchps.supabase.co";
const DEFAULT_API_KEY: &str = "sb_publishable_5bN5RarF89iKs2BeAHJNXQ_I9GWvrrL";
const API_KEY_HEADER: &str = "apikey";
const FUNCTION_PATH: &str = "/rest/v1/rpc/";
const GET_FUNCTION: &str = "mail_vault_get";
const PUT_FUNCTION: &str = "mail_vault_put";
const DELETE_FUNCTION: &str = "mail_vault_delete";
const SIGN_OUT_FUNCTION: &str = "mail_vault_sign_out";
/// What a function answers under `why` when it refuses.
const WHY_CONFLICT: &str = "conflict";
const WHY_TOKEN: &str = "token";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);

/// The vault as it is kept. Revisions only go up: 0 before the first write, and
/// one more after every write and every delete. A deleted vault has no bundle.
#[derive(Debug, Clone)]
pub struct KeptVault {
    pub revision: i64,
    pub ciphertext: Option<String>,
}

#[async_trait]
pub trait VaultRemote: Send + Sync {
    /// The vault as it stands, with no bundle when there is none to read.
    async fn get(&self) -> Result<KeptVault, VaultError>;
    /// Writes the bundle over revision `expected` (0 for the first) and answers
    /// with the new revision. `VaultError::Conflict` when another write came first.
    async fn put(
        &self,
        expected: i64,
        ciphertext: &str,
        written_by: &str,
    ) -> Result<i64, VaultError>;
    /// Deletes the vault. Answers whether there was one.
    async fn delete(&self) -> Result<bool, VaultError>;
}

fn setting(name: &str, default: &str) -> String {
    std::env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| default.to_string())
}

pub(super) fn unreachable(error: reqwest::Error) -> VaultError {
    // The error's own text can carry the address; the kind of failure is enough.
    let kind = if error.is_timeout() {
        "it did not answer in time"
    } else if error.is_connect() {
        "no connection could be made"
    } else {
        "the request failed"
    };
    VaultError::Unreachable(kind.to_string())
}

/// Todo Tooling's database API.
#[derive(Clone)]
pub struct TodoToolingApi {
    url: String,
    key: String,
    http: reqwest::Client,
}

impl TodoToolingApi {
    pub fn at(url: &str, key: &str) -> Result<Self, VaultError> {
        if !is_safe_address(url) {
            return Err(VaultError::Refused(
                "its address must start with https://, so nothing is sent in the open.".into(),
            ));
        }
        Ok(Self {
            url: url.trim_end_matches('/').to_string(),
            key: key.to_string(),
            http: reqwest::Client::new(),
        })
    }

    pub fn from_env() -> Result<Self, VaultError> {
        Self::at(
            &setting(API_URL_VAR, DEFAULT_API_URL),
            &setting(API_KEY_VAR, DEFAULT_API_KEY),
        )
    }

    pub(super) fn request(&self, method: Method, path: &str) -> RequestBuilder {
        self.http
            .request(method, format!("{}{}", self.url, path))
            .header(API_KEY_HEADER, &self.key)
            .timeout(REQUEST_TIMEOUT)
    }

    /// Calls one of the vault functions and answers with what it said.
    async fn call(&self, function: &str, arguments: Value) -> Result<Value, VaultError> {
        let response = self
            .request(Method::POST, &format!("{FUNCTION_PATH}{function}"))
            .bearer_auth(&self.key)
            .json(&arguments)
            .send()
            .await
            .map_err(unreachable)?;
        let status = response.status();
        let answer: Value = response.json().await.unwrap_or(Value::Null);
        if !status.is_success() {
            let said = answer["message"].as_str().unwrap_or("no reason given");
            return Err(VaultError::Refused(format!("{said} ({status})")));
        }
        if answer["ok"].as_bool() == Some(true) {
            return Ok(answer);
        }
        Err(match answer["why"].as_str() {
            Some(WHY_CONFLICT) => VaultError::Conflict,
            Some(WHY_TOKEN) => VaultError::Refused(
                "it does not know this computer's token. Sign in to Todo Tooling again.".into(),
            ),
            _ => VaultError::Refused("it gave an answer this version does not understand.".into()),
        })
    }
}

/// The vault of the Todo Tooling account a token belongs to.
pub struct TodoToolingVault {
    api: TodoToolingApi,
    token: String,
}

impl TodoToolingVault {
    pub fn new(api: TodoToolingApi, token: &str) -> Self {
        Self {
            api,
            token: token.trim().to_string(),
        }
    }

    /// Hands this computer's token back, so it stops working and leaves the
    /// list in Todo Tooling's Settings. The vault itself stays.
    pub async fn sign_out(&self) -> Result<(), VaultError> {
        self.api
            .call(SIGN_OUT_FUNCTION, json!({ "p_token": self.token }))
            .await
            .map(|_| ())
    }
}

#[async_trait]
impl VaultRemote for TodoToolingVault {
    async fn get(&self) -> Result<KeptVault, VaultError> {
        let answer = self
            .api
            .call(GET_FUNCTION, json!({ "p_token": self.token }))
            .await?;
        Ok(KeptVault {
            revision: answer["revision"].as_i64().unwrap_or(0),
            ciphertext: answer["ciphertext"].as_str().map(str::to_string),
        })
    }

    async fn put(
        &self,
        expected: i64,
        ciphertext: &str,
        written_by: &str,
    ) -> Result<i64, VaultError> {
        let arguments = json!({
            "p_token": self.token,
            "p_expected_revision": expected,
            "p_ciphertext": ciphertext,
            "p_written_by": written_by,
        });
        let answer = self.api.call(PUT_FUNCTION, arguments).await?;
        answer["revision"].as_i64().ok_or_else(|| {
            VaultError::Refused("it did not say which revision it wrote.".to_string())
        })
    }

    async fn delete(&self) -> Result<bool, VaultError> {
        let answer = self
            .api
            .call(DELETE_FUNCTION, json!({ "p_token": self.token }))
            .await?;
        Ok(answer["deleted"].as_bool().unwrap_or(false))
    }
}

/// This computer's vault token, made when the person signed in to account sync
/// here. It reaches the vault and nothing else; the token that sends task cards
/// is a different one and does not open the vault.
pub async fn kept_token(cache: &CacheService, encryption: &CredentialEncryption) -> Option<String> {
    let stored = cache.vault_state().await.ok()?.token?;
    encryption.decrypt(&stored).ok()
}

/// Keeps the token signing in made, encrypted like account passwords.
pub async fn keep_token(
    cache: &CacheService,
    encryption: &CredentialEncryption,
    token: &str,
) -> Result<(), VaultError> {
    let stored = encryption.encrypt_if_needed(token)?;
    Ok(cache.save_vault_token(Some(&stored)).await?)
}

/// The vault this computer is connected to.
pub async fn connected(
    cache: &CacheService,
    encryption: &CredentialEncryption,
) -> Result<TodoToolingVault, VaultError> {
    let token = kept_token(cache, encryption)
        .await
        .ok_or(VaultError::NotConnected)?;
    Ok(TodoToolingVault::new(TodoToolingApi::from_env()?, &token))
}
