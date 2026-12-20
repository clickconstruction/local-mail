// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Signing in to Todo Tooling with an email and password, once, to make this
//! computer its own token. The password is sent to Todo Tooling and nowhere
//! else; it is not kept, and the signed-in session is ended straight away. The
//! token is what this computer uses from then on, and can be revoked there.
//!
//! The token is of the kind that reaches the encrypted vault and nothing else:
//! it can not read or change the person's tasks.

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
const TOKEN_NAME_PREFIX: &str = "Local Mail account sync on ";
/// The kind of token that reaches the vault and nothing else.
const VAULT_SCOPE: &str = "vault";

fn new_token() -> String {
    let mut bytes = [0u8; TOKEN_BYTES];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    format!("{TOKEN_PREFIX}{}", URL_SAFE_NO_PAD.encode(bytes))
}

/// Signs in, makes a token named for this computer and signs out again.
/// Answers with the token; only its hash is given to Todo Tooling.
pub async fn make_token(
    api: &TodoToolingApi,
    email: &str,
    password: &str,
    computer: &str,
) -> Result<String, VaultError> {
    let response = api
        .request(Method::POST, SIGN_IN_PATH)
        .json(&json!({ "email": email.trim(), "password": password }))
        .send()
        .await
        .map_err(unreachable)?;
    let is_signed_in = response.status().is_success();
    let session: Value = response.json().await.unwrap_or(Value::Null);
    let access = match session["access_token"].as_str() {
        Some(access) if is_signed_in => access.to_string(),
        _ => {
            return Err(VaultError::Refused(
                "it did not accept that email and password.".to_string(),
            ))
        }
    };

    let token = new_token();
    let hint: String = token.chars().skip(token.len() - HINT_LENGTH).collect();
    let made = api
        .request(Method::POST, TOKENS_PATH)
        .bearer_auth(&access)
        .json(&json!({
            "name": format!("{TOKEN_NAME_PREFIX}{computer}"),
            "token_hash": hex::encode(Sha256::digest(token.as_bytes())),
            "token_hint": hint,
            "scope": VAULT_SCOPE,
        }))
        .send()
        .await;
    // The session is ended whether or not the token was made.
    let _ = api
        .request(Method::POST, SIGN_OUT_PATH)
        .bearer_auth(&access)
        .send()
        .await;
    match made.map_err(unreachable)?.status().is_success() {
        true => Ok(token),
        false => Err(VaultError::Refused(
            "it would not make a token for this computer.".to_string(),
        )),
    }
}
