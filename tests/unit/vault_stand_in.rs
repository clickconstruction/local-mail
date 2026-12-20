// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! A stand-in for the parts of Todo Tooling that account sync uses: signing in,
//! making a token, and the three vault functions, answering as the real ones do
//! (see Todo Tooling's mail_vaults migration). Kept in this process; no test
//! talks to the real Todo Tooling. Also a whole "computer" for the tests: its own
//! database, accounts file and encryption key.

use actix_web::{web, App, HttpRequest, HttpResponse, HttpServer};
use rustymail::dashboard::services::account::AccountService;
use rustymail::dashboard::services::account_store::{ImapConfig, SmtpConfig, StoredAccount};
use rustymail::dashboard::services::cache::{CacheConfig, CacheService};
use rustymail::dashboard::services::encryption::CredentialEncryption;
use rustymail::dashboard::services::vault::remote::{TodoToolingApi, TodoToolingVault};
use rustymail::dashboard::services::vault::sync::Desk;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tempfile::TempDir;
use tokio::sync::Mutex as TokioMutex;

pub const API_KEY: &str = "made-up-public-key";
pub const EMAIL: &str = "owner@example.test";
pub const PASSWORD: &str = "made-up-password";
const USER: &str = "user-1";
const MASTER_KEY_VAR: &str = "ENCRYPTION_MASTER_KEY";

#[derive(Default, Clone)]
pub struct Vault {
    pub revision: i64,
    pub ciphertext: Option<String>,
    pub written_by: String,
}

/// What the stand-in holds and what it saw.
#[derive(Default)]
pub struct Kept {
    /// Token hash → the user it belongs to. Only hashes ever arrive.
    pub tokens: HashMap<String, String>,
    /// Token hash → what kind of token it is. Only "vault" opens the vault.
    pub scopes: HashMap<String, String>,
    pub token_names: Vec<String>,
    pub vault: Vault,
    pub open_sessions: Vec<String>,
    pub sessions_made: usize,
    /// Every request body received, as text, to check what was sent.
    pub bodies: Vec<String>,
    /// Refuse the next write as if another computer had written first.
    pub conflict_once: bool,
}

type Shared = web::Data<Mutex<Kept>>;

fn bearer(request: &HttpRequest) -> String {
    request
        .headers()
        .get("Authorization")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .unwrap_or_default()
        .to_string()
}

fn has_key(request: &HttpRequest) -> bool {
    request
        .headers()
        .get("apikey")
        .and_then(|v| v.to_str().ok())
        == Some(API_KEY)
}

async fn sign_in(request: HttpRequest, body: web::Json<Value>, kept: Shared) -> HttpResponse {
    let mut kept = kept.lock().unwrap();
    kept.bodies.push(body.to_string());
    if !has_key(&request) || body["email"] != EMAIL || body["password"] != PASSWORD {
        return HttpResponse::BadRequest().json(json!({"error_code": "invalid_credentials"}));
    }
    kept.sessions_made += 1;
    let session = format!("session-{}", kept.sessions_made);
    kept.open_sessions.push(session.clone());
    HttpResponse::Ok().json(json!({"access_token": session, "user": {"id": USER}}))
}

async fn sign_out(request: HttpRequest, kept: Shared) -> HttpResponse {
    let session = bearer(&request);
    kept.lock()
        .unwrap()
        .open_sessions
        .retain(|open| *open != session);
    HttpResponse::NoContent().finish()
}

async fn make_token(request: HttpRequest, body: web::Json<Value>, kept: Shared) -> HttpResponse {
    let mut kept = kept.lock().unwrap();
    kept.bodies.push(body.to_string());
    if !kept.open_sessions.contains(&bearer(&request)) {
        return HttpResponse::Unauthorized().finish();
    }
    let hash = body["token_hash"].as_str().unwrap_or_default().to_string();
    // As the real table does: a token made without a kind is a full-access one.
    let scope = body["scope"].as_str().unwrap_or("full").to_string();
    kept.scopes.insert(hash.clone(), scope);
    kept.tokens.insert(hash, USER.to_string());
    kept.token_names
        .push(body["name"].as_str().unwrap_or_default().to_string());
    HttpResponse::Created().finish()
}

/// Deletes a token by its hash, as its owner can while signed in.
async fn remove_token(
    request: HttpRequest,
    query: web::Query<HashMap<String, String>>,
    kept: Shared,
) -> HttpResponse {
    let mut kept = kept.lock().unwrap();
    if !kept.open_sessions.contains(&bearer(&request)) {
        return HttpResponse::Unauthorized().finish();
    }
    let hash = query
        .get("token_hash")
        .and_then(|filter| filter.strip_prefix("eq."))
        .unwrap_or_default()
        .to_string();
    kept.tokens.remove(&hash);
    kept.scopes.remove(&hash);
    HttpResponse::NoContent().finish()
}

async fn vault_function(
    request: HttpRequest,
    function: web::Path<String>,
    body: web::Json<Value>,
    kept: Shared,
) -> HttpResponse {
    let mut kept = kept.lock().unwrap();
    kept.bodies.push(body.to_string());
    if !has_key(&request) {
        return HttpResponse::Unauthorized().finish();
    }
    let token = body["p_token"].as_str().unwrap_or_default();
    let hash = hex::encode(Sha256::digest(token.as_bytes()));
    let is_vault_token = kept.scopes.get(&hash).is_some_and(|scope| scope == "vault");
    if !kept.tokens.contains_key(&hash) || !is_vault_token {
        return HttpResponse::Ok().json(json!({"ok": false, "why": "token"}));
    }
    let conflict = |revision: i64| json!({"ok": false, "why": "conflict", "revision": revision});
    let answer = match function.as_str() {
        "mail_vault_get" => json!({
            "ok": true, "revision": kept.vault.revision, "ciphertext": kept.vault.ciphertext,
            "written_by": kept.vault.written_by,
        }),
        "mail_vault_put" if kept.conflict_once => {
            kept.conflict_once = false;
            conflict(kept.vault.revision)
        }
        "mail_vault_put" if body["p_expected_revision"] != kept.vault.revision => {
            conflict(kept.vault.revision)
        }
        "mail_vault_put" => {
            let sealed = body["p_ciphertext"].as_str().unwrap_or_default();
            if !sealed.starts_with("ENC:v1:") {
                return HttpResponse::BadRequest().json(json!({"message": "check constraint"}));
            }
            kept.vault = Vault {
                revision: kept.vault.revision + 1,
                ciphertext: Some(sealed.to_string()),
                written_by: body["p_written_by"]
                    .as_str()
                    .unwrap_or_default()
                    .to_string(),
            };
            json!({"ok": true, "revision": kept.vault.revision})
        }
        "mail_vault_delete" => {
            let deleted = kept.vault.ciphertext.take().is_some();
            kept.vault.revision += i64::from(deleted);
            json!({"ok": true, "deleted": deleted, "revision": kept.vault.revision})
        }
        "mail_vault_sign_out" => {
            kept.tokens.remove(&hash);
            kept.scopes.remove(&hash);
            json!({"ok": true})
        }
        _ => return HttpResponse::NotFound().finish(),
    };
    HttpResponse::Ok().json(answer)
}

/// Starts the stand-in. Answers with its address, what it keeps and its handle.
pub async fn with_todo_tooling() -> (String, Arc<Shared>, actix_web::dev::ServerHandle) {
    let kept = web::Data::new(Mutex::new(Kept::default()));
    let shared = kept.clone();
    let server = HttpServer::new(move || {
        App::new()
            .app_data(shared.clone())
            .route("/auth/v1/token", web::post().to(sign_in))
            .route("/auth/v1/logout", web::post().to(sign_out))
            .route("/rest/v1/api_tokens", web::post().to(make_token))
            .route("/rest/v1/api_tokens", web::delete().to(remove_token))
            .route("/rest/v1/rpc/{function}", web::post().to(vault_function))
    })
    .bind(("127.0.0.1", 0))
    .unwrap();
    let url = format!("http://127.0.0.1:{}", server.addrs()[0].port());
    let running = server.run();
    let handle = running.handle();
    actix_web::rt::spawn(running);
    (url, Arc::new(kept), handle)
}

pub fn api(url: &str) -> TodoToolingApi {
    TodoToolingApi::at(url, API_KEY).unwrap()
}

pub fn vault(url: &str, token: &str) -> TodoToolingVault {
    TodoToolingVault::new(api(url), token)
}

/// One computer: its own database, accounts file and encryption key.
pub struct Computer {
    pub cache: CacheService,
    pub accounts: TokioMutex<AccountService>,
    pub accounts_file: PathBuf,
    master_key: String,
    _folder: TempDir,
}

impl Computer {
    /// `key_byte` is two hex digits, repeated to make this computer's own key.
    pub async fn new(key_byte: &str) -> Self {
        let folder = TempDir::new().unwrap();
        let database = folder.path().join("cache.db");
        let mut cache = CacheService::new(CacheConfig {
            database_url: format!("sqlite:{}?mode=rwc", database.display()),
            max_memory_items: 10,
            max_folder_items: 10,
            max_cache_size_mb: 10,
            max_email_age_days: 30,
            sync_interval_seconds: 300,
        });
        cache.initialize().await.unwrap();
        let accounts_file = folder.path().join("accounts.json");
        let master_key = key_byte.repeat(32);
        // The account service takes its encryption key from the environment as it is made.
        let previous = std::env::var_os(MASTER_KEY_VAR);
        std::env::set_var(MASTER_KEY_VAR, &master_key);
        let mut service = AccountService::new(accounts_file.to_str().unwrap());
        match previous {
            Some(value) => std::env::set_var(MASTER_KEY_VAR, value),
            None => std::env::remove_var(MASTER_KEY_VAR),
        }
        service
            .initialize(cache.db_pool.clone().unwrap())
            .await
            .unwrap();
        Self {
            cache,
            accounts: TokioMutex::new(service),
            accounts_file,
            master_key,
            _folder: folder,
        }
    }

    pub fn desk(&self) -> Desk<'_> {
        Desk {
            cache: &self.cache,
            accounts: &self.accounts,
            encryption: CredentialEncryption::from_key_hex(&self.master_key).unwrap(),
        }
    }

    pub async fn keep(&self, account: StoredAccount) {
        self.accounts
            .lock()
            .await
            .adopt_stored(account)
            .await
            .unwrap();
    }

    pub async fn stored(&self) -> Vec<StoredAccount> {
        self.accounts.lock().await.stored_accounts().await.unwrap()
    }

    pub async fn addresses(&self) -> Vec<String> {
        let mut addresses: Vec<String> = self
            .stored()
            .await
            .into_iter()
            .map(|account| account.email_address)
            .collect();
        addresses.sort();
        addresses
    }
}

/// An account that signs in with a password.
pub fn password_account(address: &str, password: &str) -> StoredAccount {
    let now = chrono::Utc::now();
    StoredAccount {
        display_name: "Work".to_string(),
        email_address: address.to_string(),
        provider_type: Some("other".to_string()),
        imap: ImapConfig {
            host: "imap.example.test".to_string(),
            port: 993,
            username: address.to_string(),
            password: password.to_string(),
            use_tls: true,
            use_starttls: false,
        },
        smtp: Some(SmtpConfig {
            host: "smtp.example.test".to_string(),
            port: 465,
            username: address.to_string(),
            password: password.to_string(),
            use_tls: true,
            use_starttls: false,
        }),
        oauth_provider: None,
        oauth_access_token: None,
        oauth_refresh_token: None,
        oauth_token_expiry: None,
        is_active: true,
        created_at: now,
        updated_at: now,
    }
}

/// An account with a saved Google sign-in.
pub fn google_account(address: &str, refresh_token: &str) -> StoredAccount {
    let mut account = password_account(address, "");
    account.display_name = "Personal".to_string();
    account.provider_type = Some("gmail".to_string());
    account.oauth_provider = Some("google".to_string());
    account.oauth_access_token = Some(format!("access-for-{refresh_token}"));
    account.oauth_refresh_token = Some(refresh_token.to_string());
    account.oauth_token_expiry = Some(now_plus_an_hour());
    account
}

fn now_plus_an_hour() -> i64 {
    const SECONDS_PER_HOUR: i64 = 3600;
    chrono::Utc::now().timestamp() + SECONDS_PER_HOUR
}
