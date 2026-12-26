// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! New Inbox mail for the Mac app to announce, and the one rule that decides
//! which mail that is. Read-only: no IMAP, no message bodies, no flag changes.

use super::focus::{classify, Group};
use super::sender_prefs::{SenderPrefStore, SenderPrefs};
use super::*;

/// Names how long after it arrived a mail still counts as new, in seconds.
pub const NEW_MAIL_WINDOW_ENV: &str = "NEW_MAIL_NOTIFY_WINDOW_SECONDS";
/// A day: a Mac that was asleep or paused overnight still announces that night's
/// mail, and one that was away for weeks does not announce all of it.
const DEFAULT_NEW_MAIL_WINDOW_SECONDS: i64 = 86_400;
/// How the cached flags, a JSON list, name a mail that was read.
const SEEN_FLAG_PATTERN: &str = "%\"Seen\"%";

/// The window from the environment, or a day when it is unset or not a positive number.
pub fn new_mail_window_seconds() -> i64 {
    std::env::var(NEW_MAIL_WINDOW_ENV)
        .ok()
        .and_then(|value| value.trim().parse().ok())
        .filter(|seconds| *seconds > 0)
        .unwrap_or(DEFAULT_NEW_MAIL_WINDOW_SECONDS)
}

impl SenderPrefs {
    /// Whether new mail from this sender is announced. The owner's choice wins.
    /// Left alone, people and priority senders notify and the rest stay quiet.
    /// "Show with People" moves mail in Focus without making its sender a person.
    /// `automatic` is what `classify` made of the mail.
    pub fn notifies(&self, automatic: Group) -> bool {
        self.notify
            .unwrap_or(self.priority || self.category.unwrap_or(automatic) == Group::People)
    }
}

/// What a notification may show, and where the mail is. Never the body.
#[derive(Debug, Serialize, PartialEq)]
pub struct MailToAnnounce {
    account: String,
    folder: String,
    uid: i64,
    /// The sender's name, or the address when the mail gives no name.
    sender: String,
    subject: String,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct NewMail {
    /// The newest mail in the cache. Asking again with this as `after` answers
    /// only mail downloaded since.
    latest: i64,
    mails: Vec<MailToAnnounce>,
}

impl CacheService {
    /// Mail downloaded after the mail numbered `after` that should be announced:
    /// in the Inbox of an active account, unread, arrived within `window` seconds
    /// of `now` and after its account was added here, not snoozed, and from a
    /// sender who notifies. Without `after` nothing is announced; the answer
    /// only says where to start.
    pub async fn new_mail_to_announce(
        &self,
        after: Option<i64>,
        now: i64,
        window: i64,
    ) -> Result<NewMail, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let latest: i64 = sqlx::query_scalar("SELECT COALESCE(MAX(id), 0) FROM emails")
            .fetch_one(pool)
            .await?;
        let mut mails = Vec::new();
        let Some(after) = after else {
            return Ok(NewMail { latest, mails });
        };
        // Mail saved while this runs is left for the next call: nothing above `latest`.
        let rows = sqlx::query(
            "SELECT e.uid, f.account_id, f.name AS folder, e.from_address, e.from_name,
                    e.subject, e.in_reply_to
             FROM emails e
             JOIN folders f ON f.id = e.folder_id
             JOIN accounts a ON a.email_address = f.account_id
             LEFT JOIN snoozes s ON s.account_id = f.account_id AND s.message_id = e.message_id
             WHERE e.id > ?1 AND e.id <= ?2
               AND a.is_active = 1 AND f.name = 'INBOX' COLLATE NOCASE
               AND unixepoch(e.internal_date) > ?3 - ?4
               AND unixepoch(e.internal_date) >= COALESCE(unixepoch(a.created_at), 0)
               AND COALESCE(e.flags, '') NOT LIKE ?5
               AND (s.id IS NULL OR s.returned_at IS NOT NULL)
             ORDER BY e.id",
        )
        .bind(after)
        .bind(latest)
        .bind(now)
        .bind(window)
        .bind(SEEN_FLAG_PATTERN)
        .fetch_all(pool)
        .await?;
        let mut stores: HashMap<String, SenderPrefStore> = HashMap::new();
        for row in rows {
            let account: String = row.get("account_id");
            if !stores.contains_key(&account) {
                stores.insert(account.clone(), self.sender_prefs(&account).await?);
            }
            let field = |name: &str| row.get::<Option<&str>, _>(name).unwrap_or_default().trim();
            let address = field("from_address").to_lowercase();
            let subject = field("subject");
            let automatic = classify(&address, subject, !field("in_reply_to").is_empty());
            let notifies = match stores[&account].prefs(&address) {
                Some(prefs) => prefs.notifies(automatic),
                None => SenderPrefs::default().notifies(automatic),
            };
            if !notifies {
                continue;
            }
            mails.push(MailToAnnounce {
                folder: row.get("folder"),
                uid: row.get("uid"),
                sender: match field("from_name") {
                    "" => address,
                    name => name.to_string(),
                },
                subject: subject.to_string(),
                account,
            });
        }
        Ok(NewMail { latest, mails })
    }
}

#[cfg(test)]
#[path = "new_mail_tests.rs"]
mod tests;
