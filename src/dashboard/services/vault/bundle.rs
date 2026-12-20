// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! The bundle: the mail accounts and sign-in registrations that travel between
//! one person's computers. It leaves this computer only encrypted with the vault
//! key, so whoever stores it can not read it.

use super::registrations::Registrations;
use super::VaultError;
use crate::dashboard::services::account_store::StoredAccount;
use crate::dashboard::services::encryption::CredentialEncryption;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// The bundle layout this version writes, and the newest it can read.
pub const BUNDLE_FORMAT: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BundleAccount {
    pub account: StoredAccount,
    /// When its settings last changed. Refreshed sign-in tokens do not count.
    pub changed_at: DateTime<Utc>,
    /// When this copy of its sign-in tokens was put in the bundle.
    pub token_at: DateTime<Utc>,
}

/// An account its owner removed from every computer.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Tombstone {
    pub email_address: String,
    pub removed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Bundle {
    pub format: u32,
    /// The vault revision this bundle was written as. It is inside the encrypted
    /// part so that an older bundle can not be passed off as the newest.
    pub revision: i64,
    pub written_by: String,
    pub written_at: DateTime<Utc>,
    pub accounts: Vec<BundleAccount>,
    #[serde(default)]
    pub removed: Vec<Tombstone>,
    #[serde(default)]
    pub default_account: Option<String>,
    #[serde(default)]
    pub registrations: Registrations,
}

impl Bundle {
    /// The bundle encrypted with the vault key (`ENC:v1:…`).
    pub fn seal(&self, key_hex: &str) -> Result<String, VaultError> {
        let cipher = CredentialEncryption::from_key_hex(key_hex)?;
        Ok(cipher.encrypt(&serde_json::to_string(self)?)?)
    }

    /// Opens what `seal` made. The wrong key, or a changed byte, opens nothing.
    pub fn open(sealed: &str, key_hex: &str) -> Result<Self, VaultError> {
        let sealed = sealed.trim();
        if !CredentialEncryption::is_encrypted(sealed) {
            return Err(VaultError::NotABundle);
        }
        let cipher = CredentialEncryption::from_key_hex(key_hex)?;
        let opened = cipher.decrypt(sealed).map_err(|_| VaultError::WrongKey)?;
        let bundle: Bundle = serde_json::from_str(&opened).map_err(|_| VaultError::NotABundle)?;
        if bundle.format > BUNDLE_FORMAT {
            return Err(VaultError::NewerFormat);
        }
        Ok(bundle)
    }

    /// What the bundle holds, apart from who wrote it and when.
    fn contents(&self) -> Value {
        json!({
            "accounts": self.accounts,
            "removed": self.removed,
            "default_account": self.default_account,
            "registrations": self.registrations,
        })
    }

    /// Whether writing this bundle over `other` would change nothing.
    pub fn holds_the_same_as(&self, other: &Bundle) -> bool {
        self.contents() == other.contents()
    }
}
