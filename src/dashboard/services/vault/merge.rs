// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! How this computer's accounts and the vault's are brought into step. Nothing
//! here reads or writes anything: it takes both sides and answers with a plan.
//!
//! The rules: an account is known by its address. Where both sides have it, the
//! settings changed last win. A refreshed sign-in token is not a change, or two
//! computers would overwrite each other all day; the vault's copy of a token is
//! replaced only when it has grown old. An account removed on one computer stays
//! in the vault for the others, unless its owner removed it everywhere.

use super::bundle::{Bundle, BundleAccount, Tombstone, BUNDLE_FORMAT};
use super::registrations::Registrations;
use crate::dashboard::services::account_store::StoredAccount;
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

/// The vault's copy of a sign-in token is replaced once it is this old. Microsoft
/// stops honouring an unused token after about 90 days.
pub const TOKEN_REFRESH_DAYS: i64 = 30;

/// What this computer remembers of an account from the last sync.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Known {
    pub fingerprint: String,
    pub changed_at: DateTime<Utc>,
}

pub type KnownAccounts = BTreeMap<String, Known>;

/// This computer's side.
pub struct Here<'a> {
    pub accounts: &'a [StoredAccount],
    pub known: &'a KnownAccounts,
    pub default_account: Option<&'a str>,
    pub registrations: &'a Registrations,
    pub computer: &'a str,
    /// Put this computer's sign-in tokens in the vault even if its copy is fresh.
    pub send_sign_ins: bool,
}

/// What to do so both sides agree.
#[derive(Debug)]
pub struct Plan {
    pub add: Vec<StoredAccount>,
    pub update: Vec<StoredAccount>,
    pub remove: Vec<String>,
    /// The account to make the default here, when this computer had none.
    pub default_here: Option<String>,
    /// Registrations the vault has and this computer was started without.
    pub registrations_here: Registrations,
    pub known: KnownAccounts,
    /// The vault as it should be afterwards.
    pub bundle: Bundle,
    /// Whether `bundle` differs from what the vault holds now.
    pub upload: bool,
}

/// A fingerprint of an account's settings. Tokens are left out, apart from
/// whether there is a saved sign-in at all.
pub fn fingerprint(account: &StoredAccount) -> String {
    let settings = json!({
        "display_name": account.display_name,
        "provider_type": account.provider_type,
        "imap": account.imap,
        "smtp": account.smtp,
        "oauth_provider": account.oauth_provider,
        "is_signed_in": account.oauth_refresh_token.is_some(),
        "is_active": account.is_active,
    });
    hex::encode(Sha256::digest(settings.to_string().as_bytes()))
}

fn tokens_differ(one: &StoredAccount, other: &StoredAccount) -> bool {
    one.oauth_refresh_token != other.oauth_refresh_token
}

/// The vault's settings for an account, keeping the sign-in this computer has.
fn settings_from_vault(kept: &BundleAccount, here: &StoredAccount) -> StoredAccount {
    let mut taken = kept.account.clone();
    taken.created_at = here.created_at;
    if here.oauth_provider == taken.oauth_provider && here.oauth_refresh_token.is_some() {
        taken.oauth_access_token = here.oauth_access_token.clone();
        taken.oauth_refresh_token = here.oauth_refresh_token.clone();
        taken.oauth_token_expiry = here.oauth_token_expiry;
    }
    taken
}

pub fn plan(here: &Here, vault: Option<&Bundle>, now: DateTime<Utc>) -> Plan {
    let local: BTreeMap<&str, &StoredAccount> = here
        .accounts
        .iter()
        .map(|account| (account.email_address.as_str(), account))
        .collect();
    let kept: BTreeMap<&str, &BundleAccount> = vault
        .map(|vault| vault.accounts.iter())
        .into_iter()
        .flatten()
        .map(|entry| (entry.account.email_address.as_str(), entry))
        .collect();
    let tombstones: BTreeMap<&str, &Tombstone> = vault
        .map(|vault| vault.removed.iter())
        .into_iter()
        .flatten()
        .map(|tombstone| (tombstone.email_address.as_str(), tombstone))
        .collect();
    let addresses: BTreeSet<&str> = local
        .keys()
        .chain(kept.keys())
        .chain(tombstones.keys())
        .copied()
        .collect();

    let (mut add, mut update, mut remove) = (Vec::new(), Vec::new(), Vec::new());
    let (mut accounts, mut removed, mut known) = (Vec::new(), Vec::new(), KnownAccounts::new());
    let mut remember = |address: &str, fingerprint: String, changed_at| {
        let entry = Known {
            fingerprint,
            changed_at,
        };
        known.insert(address.to_string(), entry);
    };

    for address in addresses {
        match (local.get(address), kept.get(address)) {
            (Some(mine), theirs) => {
                let mine_print = fingerprint(mine);
                let mine_changed = match here.known.get(address) {
                    Some(before) if before.fingerprint == mine_print => before.changed_at,
                    _ => mine.updated_at,
                };
                let entry = match theirs {
                    None => match tombstones.get(address) {
                        // Its owner removed it everywhere after it last changed here.
                        Some(tombstone) if tombstone.removed_at > mine_changed => {
                            remove.push(address.to_string());
                            removed.push((*tombstone).clone());
                            continue;
                        }
                        _ => BundleAccount {
                            account: (*mine).clone(),
                            changed_at: mine_changed,
                            token_at: now,
                        },
                    },
                    Some(theirs) if fingerprint(&theirs.account) == mine_print => {
                        let is_old = now - theirs.token_at > Duration::days(TOKEN_REFRESH_DAYS);
                        if (is_old || here.send_sign_ins) && tokens_differ(mine, &theirs.account) {
                            BundleAccount {
                                account: (*mine).clone(),
                                changed_at: theirs.changed_at,
                                token_at: now,
                            }
                        } else {
                            (*theirs).clone()
                        }
                    }
                    Some(theirs) if mine_changed >= theirs.changed_at => BundleAccount {
                        account: (*mine).clone(),
                        changed_at: mine_changed,
                        token_at: now,
                    },
                    Some(theirs) => {
                        let taken = settings_from_vault(theirs, mine);
                        remember(address, fingerprint(&taken), theirs.changed_at);
                        update.push(taken);
                        accounts.push((*theirs).clone());
                        continue;
                    }
                };
                remember(address, mine_print, entry.changed_at);
                accounts.push(entry);
            }
            (None, Some(theirs)) => {
                match here.known.get(address) {
                    // It was here and was removed here: the other computers keep it.
                    Some(before) => {
                        remember(address, before.fingerprint.clone(), before.changed_at)
                    }
                    None => {
                        remember(address, fingerprint(&theirs.account), theirs.changed_at);
                        add.push(theirs.account.clone());
                    }
                }
                accounts.push((*theirs).clone());
            }
            (None, None) => removed.extend(tombstones.get(address).map(|t| (*t).clone())),
        }
    }

    let vault_registrations = vault.map(|v| v.registrations.clone()).unwrap_or_default();
    let vault_default = vault.and_then(|vault| vault.default_account.clone());
    let default_here = vault_default
        .clone()
        .filter(|address| here.accounts.is_empty() && kept.contains_key(address.as_str()));
    let bundle = Bundle {
        format: BUNDLE_FORMAT,
        revision: vault.map_or(0, |vault| vault.revision) + 1,
        written_by: here.computer.to_string(),
        written_at: now,
        accounts,
        removed,
        default_account: vault_default.or_else(|| here.default_account.map(str::to_string)),
        registrations: here.registrations.or(&vault_registrations),
    };
    Plan {
        add,
        update,
        remove,
        default_here,
        registrations_here: vault_registrations.missing_from(here.registrations),
        known,
        upload: vault.is_none_or(|vault| !bundle.holds_the_same_as(vault)),
        bundle,
    }
}
