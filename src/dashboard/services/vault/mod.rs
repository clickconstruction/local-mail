// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Account sync: one person's mail accounts and saved sign-ins, kept in step
//! between their computers through an encrypted vault at Todo Tooling.
//!
//! The bundle is encrypted here with a key that never leaves the person's
//! computers, so Todo Tooling stores it without being able to read it. Each
//! computer still talks to the mail providers on its own.

pub mod bundle;
pub mod key;
pub mod merge;
pub mod registrations;
pub mod remote;
pub mod sign_in;
pub mod sync;
pub mod worker;

use crate::dashboard::services::account::AccountError;
use crate::dashboard::services::cache::CacheError;
use crate::dashboard::services::encryption::EncryptionError;
use thiserror::Error;

#[derive(Error, Debug)]
pub enum VaultError {
    #[error("Create a recovery key, or enter the one from your other computer, first.")]
    NoKey,
    #[error("That is not a whole recovery key. It has 64 letters and digits.")]
    BadRecoveryKey,
    #[error("This recovery key does not open these accounts. Check it against the one you saved.")]
    WrongKey,
    #[error("This is not a Local Mail accounts file.")]
    NotABundle,
    #[error(
        "These accounts were saved by a newer Local Mail. Update Local Mail on this computer."
    )]
    NewerFormat,
    #[error("Sign in to Todo Tooling first, or add a token on the Connect screen.")]
    NotConnected,
    #[error("Todo Tooling refused: {0}")]
    Refused(String),
    #[error("Todo Tooling could not be reached: {0}")]
    Unreachable(String),
    #[error("Another computer wrote the vault at the same moment. Sync again.")]
    Conflict,
    #[error("The vault at Todo Tooling is older than the one this computer last saw, so nothing was taken from it.")]
    RolledBack,
    #[error(
        "Todo Tooling already holds a vault for this account. Enter its recovery key instead."
    )]
    VaultExists,
    #[error("There is no vault at Todo Tooling yet. Sync once first.")]
    NoVault,
    #[error("{0}")]
    Encryption(#[from] EncryptionError),
    #[error("{0}")]
    Cache(#[from] CacheError),
    #[error("{0}")]
    Account(#[from] AccountError),
    #[error("The accounts could not be read or written: {0}")]
    Json(#[from] serde_json::Error),
}
