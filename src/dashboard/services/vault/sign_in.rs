// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Signing in to Todo Tooling with an email and password, once, to make this
//! computer its own token. The password is sent to Todo Tooling and nowhere
//! else; it is not kept, and the signed-in session is ended straight away. The
//! token is what this computer uses from then on, and can be revoked there.
//!
//! Two kinds of token are made this way. Account sync's reaches the encrypted
//! vault and nothing else: it can not read or change the person's tasks. The
//! Connect screen's is the kind Todo Tooling gives other apps, which the task
//! cards need.

use super::remote::{unreachable, TodoToolingApi};
use super::VaultError;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use rand::RngCore;
use reqwest::Method;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const SIGN_IN_PATH: &str = "/auth/v1/token?grant_type=password";
const SIGN_OUT_PATH: &str = "/auth/v1/logout?scope=local";
const TOKENS_PATH: &str = "/rest/v1/api_tokens";
/// Todo Tooling's tokens start with this, followed by 32 random bytes.
const TOKEN_PREFIX: &str = "tt_";
const TOKEN_BYTES: usize = 32;
/// The last characters of a token, shown in Todo Tooling to tell tokens apart.
const HINT_LENGTH: usize = 4;

/// A kind of token this computer makes for itself.
pub struct TokenKind {
    /// What the token is called in Todo Tooling's Settings, before the computer's name.
    name_prefix: &'static str,
    /// What Todo Tooling lets the token do.
    scope: &'static str,
}

/// Reaches the encrypted vault and nothing else.
pub const VAULT_TOKEN: TokenKind = TokenKind {
    name_prefix: "Local Mail account sync on ",
    scope: "vault",
};

/// Reads and changes the person's tasks, as the task cards need.
pub const TASKS_TOKEN: TokenKind = TokenKind {
    name_prefix: "Local Mail task cards on ",
    scope: "full",
};

fn new_token() -> String {
    let mut bytes = [0u8; TOKEN_BYTES];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    format!("{TOKEN_PREFIX}{}", URL_SAFE_NO_PAD.encode(bytes))
}

fn hash_of(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

/// The person signed in to Todo Tooling, for as long as it takes to make a token.
pub struct Session<'a> {
    api: &'a TodoToolingApi,
    access: String,
}

/// Signs in. Whoever signs in signs out again, whatever happens in between.
pub async fn sign_in<'a>(
    api: &'a TodoToolingApi,
    email: &str,
    password: &str,
) -> Result<Session<'a>, VaultError> {
    let response = api
        .request(Method::POST, SIGN_IN_PATH)
        .json(&json!({ "email": email.trim(), "password": password }))
        .send()
        .await
        .map_err(unreachable)?;
    let is_signed_in = response.status().is_success();
    let session: Value = response.json().await.unwrap_or(Value::Null);
    match session["access_token"].as_str() {
        Some(access) if is_signed_in => Ok(Session {
            api,
            access: access.to_string(),
        }),
        _ => Err(VaultError::Refused(
            "it did not accept that email and password.".to_string(),
        )),
    }
}

impl Session<'_> {
    /// Makes a token named for this computer. Answers with the token; only its
    /// hash is given to Todo Tooling.
    pub async fn make_token(&self, kind: &TokenKind, computer: &str) -> Result<String, VaultError> {
        let token = new_token();
        let hint: String = token.chars().skip(token.len() - HINT_LENGTH).collect();
        let made = self
            .api
            .request(Method::POST, TOKENS_PATH)
            .bearer_auth(&self.access)
            .json(&json!({
                "name": format!("{}{computer}", kind.name_prefix),
                "token_hash": hash_of(&token),
                "token_hint": hint,
                "scope": kind.scope,
            }))
            .send()
            .await
            .map_err(unreachable)?;
        match made.status().is_success() {
            true => Ok(token),
            false => Err(VaultError::Refused(
                "it would not make a token for this computer.".to_string(),
            )),
        }
    }

    /// Takes back a token made in this session that turned out not to work, so
    /// it is not left behind in Todo Tooling. Says whether it was taken back.
    pub async fn remove_token(&self, token: &str) -> bool {
        let path = format!("{TOKENS_PATH}?token_hash=eq.{}", hash_of(token));
        self.api
            .request(Method::DELETE, &path)
            .bearer_auth(&self.access)
            .send()
            .await
            .is_ok_and(|answer| answer.status().is_success())
    }

    /// Ends the session.
    pub async fn sign_out(self) {
        let _ = self
            .api
            .request(Method::POST, SIGN_OUT_PATH)
            .bearer_auth(&self.access)
            .send()
            .await;
    }
}

/// Signs in, makes account sync's token named for this computer and signs out
/// again. Answers with the token.
pub async fn make_token(
    api: &TodoToolingApi,
    email: &str,
    password: &str,
    computer: &str,
) -> Result<String, VaultError> {
    let session = sign_in(api, email, password).await?;
    let made = session.make_token(&VAULT_TOKEN, computer).await;
    // The session is ended whether or not the token was made.
    session.sign_out().await;
    made
}
