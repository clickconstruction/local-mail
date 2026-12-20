// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Account sync as it is run: the recovery key, the encrypted file, and bringing
//! this computer and the vault into step. `merge` decides; this reads and writes.

use super::bundle::{Bundle, Tombstone};
use super::key;
use super::merge::{self, Here, KnownAccounts, Plan};
use super::registrations::{self, Registrations};
use super::remote::VaultRemote;
use super::VaultError;
use crate::dashboard::services::account::AccountService;
use crate::dashboard::services::account_store::StoredAccount;
use crate::dashboard::services::cache::CacheService;
use crate::dashboard::services::encryption::CredentialEncryption;
use chrono::{DateTime, Utc};
use serde::Serialize;
use tokio::sync::Mutex as TokioMutex;

const COMPUTER_NAME_VAR: &str = "VAULT_COMPUTER_NAME";
const UNNAMED_COMPUTER: &str = "a computer";
/// A write that loses to another computer's is planned again this many times.
const SYNC_ATTEMPTS: usize = 3;

/// What account sync works on: this computer's state and its accounts.
pub struct Desk<'a> {
    pub cache: &'a CacheService,
    pub accounts: &'a TokioMutex<AccountService>,
    pub encryption: CredentialEncryption,
}

/// What a sync or an import did, for the person to read.
#[derive(Debug, Default, Serialize)]
pub struct SyncReport {
    pub added: Vec<String>,
    pub updated: Vec<String>,
    pub removed: Vec<String>,
    /// What could not be done this time, in words. It is tried again next time.
    pub problems: Vec<String>,
    /// Whether this computer wrote the vault.
    pub uploaded: bool,
    pub revision: i64,
    /// A sign-in registration arrived: it is used once Local Mail is reopened.
    pub restart_needed: bool,
}

#[derive(Debug, Serialize)]
pub struct VaultStatus {
    pub has_key: bool,
    pub is_on: bool,
    pub is_signed_in: bool,
    pub revision: i64,
    pub synced_at: Option<DateTime<Utc>>,
    pub last_error: Option<String>,
    pub restart_needed: bool,
}

/// This computer's name, as its writes to the vault are signed.
pub fn computer_name() -> String {
    std::env::var(COMPUTER_NAME_VAR)
        .ok()
        .or_else(|| sysinfo::System::host_name().ok())
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| UNNAMED_COMPUTER.to_string())
}

struct Local {
    accounts: Vec<StoredAccount>,
    default_account: Option<String>,
    known: KnownAccounts,
    seen_revision: i64,
}

impl Desk<'_> {
    pub fn new<'a>(cache: &'a CacheService, accounts: &'a TokioMutex<AccountService>) -> Desk<'a> {
        Desk {
            cache,
            accounts,
            encryption: CredentialEncryption::new(),
        }
    }

    async fn kept_key(&self) -> Result<Option<String>, VaultError> {
        let stored = self.cache.vault_state().await?.vault_key;
        Ok(match stored {
            Some(stored) => Some(self.encryption.decrypt(&stored)?),
            None => None,
        })
    }

    async fn vault_key(&self) -> Result<String, VaultError> {
        self.kept_key().await?.ok_or(VaultError::NoKey)
    }

    async fn keep_key(&self, key_hex: &str) -> Result<(), VaultError> {
        let stored = self.encryption.encrypt_if_needed(key_hex)?;
        Ok(self.cache.save_vault_key(Some(&stored)).await?)
    }

    pub async fn status(&self, is_signed_in: bool) -> Result<VaultStatus, VaultError> {
        let state = self.cache.vault_state().await?;
        let arrived = registrations::saved(self.cache, &self.encryption).await;
        Ok(VaultStatus {
            has_key: state.vault_key.is_some(),
            is_on: state.is_on,
            is_signed_in,
            revision: state.revision,
            synced_at: state.synced_at,
            last_error: state.last_error,
            restart_needed: !arrived.missing_from(&Registrations::from_env()).is_empty(),
        })
    }

    /// The recovery key: this computer's, or a new one when it has none. A new
    /// one is refused while a vault it could not open is already kept.
    pub async fn recovery_key(
        &self,
        remote: Option<&dyn VaultRemote>,
    ) -> Result<String, VaultError> {
        if let Some(key_hex) = self.kept_key().await? {
            return Ok(key::recovery_key(&key_hex));
        }
        if let Some(remote) = remote {
            if remote.get().await?.ciphertext.is_some() {
                return Err(VaultError::VaultExists);
            }
        }
        let key_hex = key::generate();
        self.keep_key(&key_hex).await?;
        Ok(key::recovery_key(&key_hex))
    }

    /// Takes the recovery key typed on a new computer. With a vault to try it on,
    /// a key that does not open it is refused and nothing changes.
    pub async fn enter_recovery_key(
        &self,
        remote: Option<&dyn VaultRemote>,
        typed: &str,
    ) -> Result<(), VaultError> {
        let key_hex = key::from_recovery_key(typed).ok_or(VaultError::BadRecoveryKey)?;
        if let Some(remote) = remote {
            if let Some(sealed) = remote.get().await?.ciphertext {
                Bundle::open(&sealed, &key_hex)?;
            }
        }
        self.keep_key(&key_hex).await
    }

    async fn local(&self) -> Result<Local, VaultError> {
        let state = self.cache.vault_state().await?;
        let service = self.accounts.lock().await;
        Ok(Local {
            accounts: service.stored_accounts().await?,
            default_account: service.default_account_address().await?,
            known: serde_json::from_str(&state.known_accounts).unwrap_or_default(),
            seen_revision: state.revision,
        })
    }

    fn plan(local: &Local, vault: Option<&Bundle>, send_sign_ins: bool) -> Plan {
        let here = Here {
            accounts: &local.accounts,
            known: &local.known,
            default_account: local.default_account.as_deref(),
            registrations: &Registrations::from_env(),
            computer: &computer_name(),
            send_sign_ins,
        };
        merge::plan(&here, vault, Utc::now())
    }

    /// Does this computer's part of a plan. One account that can not be changed
    /// right now is noted and does not stop the others.
    async fn apply(&self, plan: &Plan) -> Result<SyncReport, VaultError> {
        let mut report = SyncReport::default();
        let service = self.accounts.lock().await;
        for (account, is_new) in plan
            .add
            .iter()
            .map(|account| (account, true))
            .chain(plan.update.iter().map(|account| (account, false)))
        {
            let address = account.email_address.clone();
            match service.adopt_stored(account.clone()).await {
                Ok(()) if is_new => report.added.push(address),
                Ok(()) => report.updated.push(address),
                Err(e) => report.problems.push(format!("{address}: {e}")),
            }
        }
        for address in &plan.remove {
            match service.delete_account(address).await {
                Ok(()) => report.removed.push(address.clone()),
                Err(e) => report.problems.push(format!("{address}: {e}")),
            }
        }
        if let Some(address) = plan.default_here.as_deref() {
            if report.added.iter().any(|added| added == address) {
                if let Err(e) = service.set_default_account(address).await {
                    report.problems.push(format!("{address}: {e}"));
                }
            }
        }
        if !plan.registrations_here.is_empty() {
            let kept = registrations::saved(self.cache, &self.encryption).await;
            let all = serde_json::to_string(&plan.registrations_here.or(&kept))?;
            let stored = self.encryption.encrypt_if_needed(&all)?;
            self.cache.save_vault_registrations(&stored).await?;
            report.restart_needed = true;
        }
        Ok(report)
    }

    /// Every account on this computer as one encrypted file.
    pub async fn export(&self) -> Result<String, VaultError> {
        let key_hex = self.vault_key().await?;
        let mut local = self.local().await?;
        // A file holds what is here now, whatever was synced before.
        local.known = KnownAccounts::new();
        Self::plan(&local, None, true).bundle.seal(&key_hex)
    }

    /// Takes in the accounts from a file made by `export` with the same key.
    pub async fn import(&self, sealed: &str) -> Result<SyncReport, VaultError> {
        let key_hex = self.vault_key().await?;
        let bundle = Bundle::open(sealed, &key_hex)?;
        let plan = Self::plan(&self.local().await?, Some(&bundle), false);
        let report = self.apply(&plan).await?;
        self.cache
            .note_vault_known(&serde_json::to_string(&plan.known)?)
            .await?;
        Ok(report)
    }

    /// The vault's revision and its bundle opened, checked against the newest
    /// revision this computer saw.
    async fn read(
        &self,
        remote: &dyn VaultRemote,
        key_hex: &str,
        seen_revision: i64,
    ) -> Result<(i64, Option<Bundle>), VaultError> {
        let kept = remote.get().await?;
        if kept.revision < seen_revision {
            return Err(VaultError::RolledBack);
        }
        let Some(sealed) = kept.ciphertext else {
            return Ok((kept.revision, None));
        };
        let bundle = Bundle::open(&sealed, key_hex)?;
        // An old bundle put back in place of the newest has an old revision
        // inside it, which whoever stores the vault can not change.
        if bundle.revision != kept.revision {
            return Err(VaultError::RolledBack);
        }
        Ok((kept.revision, Some(bundle)))
    }

    async fn sync_once(
        &self,
        remote: &dyn VaultRemote,
        send_sign_ins: bool,
    ) -> Result<SyncReport, VaultError> {
        let key_hex = self.vault_key().await?;
        let local = self.local().await?;
        let (revision, vault) = self.read(remote, &key_hex, local.seen_revision).await?;
        let mut plan = Self::plan(&local, vault.as_ref(), send_sign_ins);
        plan.bundle.revision = revision + 1;
        let mut report = self.apply(&plan).await?;
        report.revision = revision;
        if plan.upload {
            let sealed = plan.bundle.seal(&key_hex)?;
            report.revision = remote
                .put(report.revision, &sealed, &plan.bundle.written_by)
                .await?;
            report.uploaded = true;
        }
        self.cache
            .note_vault_synced(report.revision, &serde_json::to_string(&plan.known)?)
            .await?;
        Ok(report)
    }

    /// Brings this computer and the vault into step, and notes how it went.
    pub async fn sync(
        &self,
        remote: &dyn VaultRemote,
        send_sign_ins: bool,
    ) -> Result<SyncReport, VaultError> {
        let mut outcome = Err(VaultError::Conflict);
        for _ in 0..SYNC_ATTEMPTS {
            outcome = self.sync_once(remote, send_sign_ins).await;
            if !matches!(outcome, Err(VaultError::Conflict)) {
                break;
            }
        }
        if let Err(e) = &outcome {
            self.cache.note_vault_error(Some(&e.to_string())).await?;
        }
        outcome
    }

    /// Removes an account from the vault for every computer. Each one, this one
    /// included, removes its own copy when it next syncs.
    pub async fn forget_everywhere(
        &self,
        remote: &dyn VaultRemote,
        address: &str,
    ) -> Result<(), VaultError> {
        let key_hex = self.vault_key().await?;
        let seen_revision = self.cache.vault_state().await?.revision;
        let (replaced, bundle) = self.read(remote, &key_hex, seen_revision).await?;
        let mut bundle = bundle.ok_or(VaultError::NoVault)?;
        bundle
            .accounts
            .retain(|kept| kept.account.email_address != address);
        bundle.removed.retain(|gone| gone.email_address != address);
        bundle.removed.push(Tombstone {
            email_address: address.to_string(),
            removed_at: Utc::now(),
        });
        bundle.revision = replaced + 1;
        bundle.written_by = computer_name();
        bundle.written_at = Utc::now();
        remote
            .put(replaced, &bundle.seal(&key_hex)?, &bundle.written_by)
            .await?;
        Ok(())
    }

    /// Deletes the vault at Todo Tooling and stops syncing here. Accounts on
    /// each computer stay. A computer still syncing will write a new vault.
    pub async fn delete_vault(&self, remote: &dyn VaultRemote) -> Result<bool, VaultError> {
        let was_there = remote.delete().await?;
        self.cache.turn_vault(false).await?;
        Ok(was_there)
    }
}
