// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Snooze: putting an Inbox mail away until later. The rules of it, for the
//! dashboard and the MCP tools alike. The mail stays in the Inbox on the mail
//! server and is only hidden here, so nothing is lost if this computer is off
//! when its time comes: it is back the next time the app is open.

use crate::dashboard::services::cache::snoozes::{Snooze, BECAUSE_ASKED};
use crate::dashboard::services::cache::{CacheError, CacheService, CachedEmail};
use chrono::{DateTime, Utc};
use serde::Serialize;
use thiserror::Error;

/// The only folder mail can be snoozed in.
pub const SNOOZE_FOLDER: &str = "INBOX";
/// What the list of snoozed mail is called. No mail server has a folder for it.
const SNOOZED_LIST_NAME: &str = "Snoozed";

#[derive(Error, Debug)]
pub enum SnoozeError {
    #[error("{0}")]
    Invalid(String),
    #[error("{0}")]
    NotFound(String),
    #[error(transparent)]
    Cache(#[from] CacheError),
}

/// What is snoozed for an account.
#[derive(Debug, Serialize)]
pub struct Snoozed {
    /// Every snooze of the account, asleep or already back.
    pub snoozes: Vec<Snooze>,
    /// The mail that is asleep, soonest back first.
    pub emails: Vec<CachedEmail>,
    pub folder: &'static str,
    pub count: usize,
}

pub fn is_snooze_folder(folder: &str) -> bool {
    folder.eq_ignore_ascii_case(SNOOZE_FOLDER)
}

fn ended() -> SnoozeError {
    SnoozeError::NotFound("That snooze has ended.".into())
}

fn still_to_come(wake_at: DateTime<Utc>, now: DateTime<Utc>) -> Result<(), SnoozeError> {
    if wake_at > now {
        return Ok(());
    }
    Err(SnoozeError::Invalid(
        "Choose a time that is still to come.".into(),
    ))
}

async fn existing(cache: &CacheService, id: i64) -> Result<Snooze, SnoozeError> {
    cache.snooze(id).await?.ok_or_else(ended)
}

/// What is snoozed for the account as of `now`: wake-ups that are due are settled first.
pub async fn snoozed(
    cache: &CacheService,
    account_id: &str,
    now: DateTime<Utc>,
) -> Result<Snoozed, SnoozeError> {
    cache.settle_snoozes(now).await?;
    let emails = cache.snoozed_emails(account_id).await?;
    Ok(Snoozed {
        snoozes: cache.snoozes_for_account(account_id).await?,
        count: emails.len(),
        emails,
        folder: SNOOZED_LIST_NAME,
    })
}

/// Puts the Inbox mail with `uid` away until `wake_at`.
pub async fn snooze_mail(
    cache: &CacheService,
    account_id: &str,
    folder: &str,
    uid: u32,
    wake_at: DateTime<Utc>,
    now: DateTime<Utc>,
) -> Result<Snooze, SnoozeError> {
    if !is_snooze_folder(folder) {
        return Err(SnoozeError::Invalid(
            "Only mail in the Inbox can be snoozed.".into(),
        ));
    }
    still_to_come(wake_at, now)?;
    let mail = cache
        .get_email_by_uid_for_account(folder, uid, account_id)
        .await?
        .ok_or_else(|| SnoozeError::NotFound("This mail is no longer in the Inbox.".into()))?;
    // A snooze holds on to its mail by Message-ID, the one name a mail keeps.
    let message_id = mail
        .message_id
        .filter(|id| !id.trim().is_empty())
        .ok_or_else(|| {
            SnoozeError::Invalid("This mail has no Message-ID, so it cannot be snoozed.".into())
        })?;
    let id = cache.snooze_mail(account_id, &message_id, wake_at).await?;
    existing(cache, id).await
}

/// Gives a snooze that is still asleep another time.
pub async fn change_snooze(
    cache: &CacheService,
    id: i64,
    wake_at: DateTime<Utc>,
    now: DateTime<Utc>,
) -> Result<Snooze, SnoozeError> {
    still_to_come(wake_at, now)?;
    if !cache.change_snooze(id, wake_at).await? {
        return Err(ended());
    }
    existing(cache, id).await
}

/// Takes a snooze back: the mail is where it was, as if it had never been snoozed.
pub async fn cancel_snooze(cache: &CacheService, id: i64) -> Result<(), SnoozeError> {
    if cache.cancel_snooze(id).await? {
        return Ok(());
    }
    Err(ended())
}

/// Brings a snoozed mail back to the top of the Inbox now.
pub async fn wake_now(
    cache: &CacheService,
    id: i64,
    now: DateTime<Utc>,
) -> Result<Snooze, SnoozeError> {
    if !cache.wake_snooze(id, BECAUSE_ASKED, now).await? {
        return Err(ended());
    }
    existing(cache, id).await
}
