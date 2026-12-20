// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Sign-in registrations: the Google Desktop app and the Microsoft app a person
//! registered. A saved sign-in only works with the registration it was made
//! with, so the registrations travel in the bundle with the accounts.

use crate::dashboard::services::cache::CacheService;
use crate::dashboard::services::encryption::CredentialEncryption;
use log::warn;
use serde::{Deserialize, Serialize};

const GOOGLE_CLIENT_ID: &str = "GOOGLE_CLIENT_ID";
const GOOGLE_CLIENT_SECRET: &str = "GOOGLE_CLIENT_SECRET";
const MICROSOFT_CLIENT_ID: &str = "MICROSOFT_CLIENT_ID";
const MICROSOFT_CLIENT_SECRET: &str = "MICROSOFT_CLIENT_SECRET";
const MICROSOFT_TENANT_ID: &str = "MICROSOFT_TENANT_ID";

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Registration {
    pub client_id: String,
    #[serde(default)]
    pub client_secret: Option<String>,
    #[serde(default)]
    pub tenant_id: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Registrations {
    #[serde(default)]
    pub google: Option<Registration>,
    #[serde(default)]
    pub microsoft: Option<Registration>,
}

fn setting(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|value| !value.is_empty())
}

fn fill(name: &str, value: Option<&str>) {
    if let (None, Some(value)) = (setting(name), value) {
        std::env::set_var(name, value);
    }
}

impl Registrations {
    /// The registrations this computer was started with.
    pub fn from_env() -> Self {
        let registration = |id: &str, secret: &str, tenant: Option<&str>| {
            Some(Registration {
                client_id: setting(id)?,
                client_secret: setting(secret),
                tenant_id: tenant.and_then(setting),
            })
        };
        Self {
            google: registration(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, None),
            microsoft: registration(
                MICROSOFT_CLIENT_ID,
                MICROSOFT_CLIENT_SECRET,
                Some(MICROSOFT_TENANT_ID),
            ),
        }
    }

    pub fn is_empty(&self) -> bool {
        self.google.is_none() && self.microsoft.is_none()
    }

    /// These, with `other` filling in each one that is missing.
    pub fn or(&self, other: &Registrations) -> Registrations {
        Registrations {
            google: self.google.clone().or_else(|| other.google.clone()),
            microsoft: self.microsoft.clone().or_else(|| other.microsoft.clone()),
        }
    }

    /// The ones in `self` that `here` has none of.
    pub fn missing_from(&self, here: &Registrations) -> Registrations {
        Registrations {
            google: self.google.clone().filter(|_| here.google.is_none()),
            microsoft: self.microsoft.clone().filter(|_| here.microsoft.is_none()),
        }
    }

    /// Gives the server each registration it was started without. The sign-in
    /// code reads them from the environment, where the Mac app also puts its own.
    fn fill_env(&self) {
        if let Some(google) = &self.google {
            fill(GOOGLE_CLIENT_ID, Some(&google.client_id));
            fill(GOOGLE_CLIENT_SECRET, google.client_secret.as_deref());
        }
        if let Some(microsoft) = &self.microsoft {
            let had_none = setting(MICROSOFT_CLIENT_ID).is_none();
            fill(MICROSOFT_CLIENT_ID, Some(&microsoft.client_id));
            if had_none {
                // A secret or tenant belongs to its own client id, never to another.
                fill(MICROSOFT_CLIENT_SECRET, microsoft.client_secret.as_deref());
                fill(MICROSOFT_TENANT_ID, microsoft.tenant_id.as_deref());
            }
        }
    }
}

/// The registrations that arrived here by sync, as kept on this computer.
pub async fn saved(cache: &CacheService, encryption: &CredentialEncryption) -> Registrations {
    let kept = match cache.vault_state().await {
        Ok(state) => state.registrations,
        Err(e) => {
            warn!("The synced sign-in registrations could not be read: {}", e);
            None
        }
    };
    kept.and_then(|kept| encryption.decrypt(&kept).ok())
        .and_then(|json| serde_json::from_str(&json).ok())
        .unwrap_or_default()
}

/// Run once as the server starts, before the sign-in services read their settings.
pub async fn fill_env_from_saved(cache: &CacheService) {
    saved(cache, &CredentialEncryption::new()).await.fill_env();
}
