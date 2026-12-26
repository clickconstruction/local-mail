// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Snoozed mail in the cache: which Inbox mail is put away until later, and which
//! has come back. The mail never leaves the Inbox; these rows only hide it here.

use super::*;
use chrono::Duration;

/// The folder snooze works in, as every mail server names it.
const INBOX_IS: &str = "f.name = 'INBOX' COLLATE NOCASE";
/// How long a mail that came back keeps its place and marker before its row is dropped.
const RETURNED_KEPT_DAYS: i64 = 30;
/// A wake-up this long overdue when it is noticed happened while the app was not running.
const MISSED_AFTER_SECONDS: i64 = 60;
/// A mail woken by a reply sorts just under that reply.
const UNDER_REPLY_SECONDS: i64 = 1;

pub const BECAUSE_TIME: &str = "time";
pub const BECAUSE_REPLY: &str = "reply";
pub const BECAUSE_ASKED: &str = "asked";

/// A snooze, with what names its mail in the Inbox now.
#[derive(Debug, Clone, Serialize)]
pub struct Snooze {
    pub id: i64,
    pub account_id: String,
    pub message_id: String,
    pub uid: u32,
    pub subject: Option<String>,
    pub from_name: Option<String>,
    pub wake_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
    pub returned_at: Option<DateTime<Utc>>,
    pub returned_because: Option<String>,
    pub seen_at: Option<DateTime<Utc>>,
    pub missed: bool,
}

/// A SELECT of every snooze whose mail is in the Inbox, completed by `$tail`.
/// A snooze whose mail has left the Inbox is not listed.
macro_rules! select_snoozes {
    ($tail:literal) => {
        concat!(
            "SELECT s.id, s.account_id, s.message_id, s.wake_at, s.created_at, \
                    s.returned_at, s.returned_because, s.seen_at, s.missed, \
                    e.uid, e.subject, e.from_name \
             FROM snoozes s \
             JOIN folders f ON f.account_id = s.account_id AND f.name = 'INBOX' COLLATE NOCASE \
             JOIN emails e ON e.folder_id = f.id AND e.message_id = s.message_id ",
            $tail
        )
    };
}

fn snooze_from(row: sqlx::sqlite::SqliteRow) -> Snooze {
    Snooze {
        id: row.get("id"),
        account_id: row.get("account_id"),
        message_id: row.get("message_id"),
        uid: row.get::<i64, _>("uid") as u32,
        subject: row.get("subject"),
        from_name: row.get("from_name"),
        wake_at: row.get("wake_at"),
        created_at: row.get("created_at"),
        returned_at: row.get("returned_at"),
        returned_because: row.get("returned_because"),
        seen_at: row.get("seen_at"),
        missed: row.get("missed"),
    }
}

impl CacheService {
    /// Puts a mail away until `wake_at` and answers the snooze's id. A mail that was
    /// snoozed before starts over.
    pub async fn snooze_mail(
        &self,
        account_id: &str,
        message_id: &str,
        wake_at: DateTime<Utc>,
    ) -> Result<i64, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let id = sqlx::query_scalar::<_, i64>(
            "INSERT INTO snoozes (account_id, message_id, wake_at, created_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT (account_id, message_id) DO UPDATE SET
                wake_at = excluded.wake_at, created_at = excluded.created_at,
                returned_at = NULL, returned_because = NULL, seen_at = NULL, missed = 0
             RETURNING id",
        )
        .bind(account_id)
        .bind(message_id)
        .bind(wake_at)
        .bind(Utc::now())
        .fetch_one(pool)
        .await?;
        Ok(id)
    }

    pub async fn snooze(&self, id: i64) -> Result<Option<Snooze>, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let row = sqlx::query(select_snoozes!("WHERE s.id = ? GROUP BY s.id"))
            .bind(id)
            .fetch_optional(pool)
            .await?;
        Ok(row.map(snooze_from))
    }

    /// Every snooze of the account whose mail is in the Inbox, asleep or already back.
    pub async fn snoozes_for_account(&self, account_id: &str) -> Result<Vec<Snooze>, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let rows = sqlx::query(select_snoozes!(
            "WHERE s.account_id = ? GROUP BY s.id ORDER BY s.wake_at, s.id"
        ))
        .bind(account_id)
        .fetch_all(pool)
        .await?;
        Ok(rows.into_iter().map(snooze_from).collect())
    }

    /// Gives a snooze that is still asleep another time. Says whether there was such a snooze.
    pub async fn change_snooze(&self, id: i64, wake_at: DateTime<Utc>) -> Result<bool, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let changed =
            sqlx::query("UPDATE snoozes SET wake_at = ? WHERE id = ? AND returned_at IS NULL")
                .bind(wake_at)
                .bind(id)
                .execute(pool)
                .await?;
        Ok(changed.rows_affected() > 0)
    }

    /// Takes a snooze back as if it had never been made: the mail is at its own place again.
    pub async fn cancel_snooze(&self, id: i64) -> Result<bool, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let gone = sqlx::query("DELETE FROM snoozes WHERE id = ?")
            .bind(id)
            .execute(pool)
            .await?;
        Ok(gone.rows_affected() > 0)
    }

    /// Brings a mail that is asleep back to the top of the Inbox as of `at`.
    pub async fn wake_snooze(
        &self,
        id: i64,
        because: &str,
        at: DateTime<Utc>,
    ) -> Result<bool, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let woken = sqlx::query(
            "UPDATE snoozes SET returned_at = ?, returned_because = ?
             WHERE id = ? AND returned_at IS NULL",
        )
        .bind(at)
        .bind(because)
        .bind(id)
        .execute(pool)
        .await?;
        Ok(woken.rows_affected() > 0)
    }

    /// Notes that the owner has opened a mail since it came back.
    pub async fn mark_snooze_seen(&self, id: i64) -> Result<(), CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        sqlx::query(
            "UPDATE snoozes SET seen_at = ?
             WHERE id = ? AND returned_at IS NOT NULL AND seen_at IS NULL",
        )
        .bind(Utc::now())
        .bind(id)
        .execute(pool)
        .await?;
        Ok(())
    }

    /// Brings back every mail whose time has come or whose conversation got a reply,
    /// as of `now`. Called before snoozes are read, so nothing has to run on a clock:
    /// a wake-up that passed while the app was closed is settled at the next read.
    pub async fn settle_snoozes(&self, now: DateTime<Utc>) -> Result<(), CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        sqlx::query("DELETE FROM snoozes WHERE returned_at IS NOT NULL AND returned_at < ?")
            .bind(now - Duration::days(RETURNED_KEPT_DAYS))
            .execute(pool)
            .await?;
        // A mail that left the Inbox while it was asleep has nothing to come back to.
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "DELETE FROM snoozes WHERE returned_at IS NULL AND wake_at <= ?
               AND NOT EXISTS (SELECT 1 FROM emails e JOIN folders f ON f.id = e.folder_id
                                WHERE f.account_id = snoozes.account_id AND {INBOX_IS}
                                  AND e.message_id = snoozes.message_id)"
        )))
        .bind(now)
        .execute(pool)
        .await?;
        sqlx::query(
            "UPDATE snoozes SET returned_at = ?, returned_because = ?, missed = (wake_at <= ?)
             WHERE returned_at IS NULL AND wake_at <= ?",
        )
        .bind(now)
        .bind(BECAUSE_TIME)
        .bind(now - Duration::seconds(MISSED_AFTER_SECONDS))
        .bind(now)
        .execute(pool)
        .await?;
        self.wake_snoozes_replied_to().await
    }

    /// A reply that arrived on a snoozed conversation ends the snooze early.
    async fn wake_snoozes_replied_to(&self) -> Result<(), CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let replies = sqlx::query(sqlx::AssertSqlSafe(format!(
            "SELECT s.id, e.date, e.internal_date
             FROM snoozes s
             JOIN folders f ON f.account_id = s.account_id AND {INBOX_IS}
             JOIN emails e ON e.folder_id = f.id
             WHERE s.returned_at IS NULL AND e.message_id IS NOT s.message_id
               AND (instr(COALESCE(e.in_reply_to, ''), s.message_id) > 0
                    OR instr(COALESCE(e.references_header, ''), s.message_id) > 0)
               AND COALESCE(e.internal_date, e.date) > s.created_at"
        )))
        .fetch_all(pool)
        .await?;
        let mut newest: HashMap<i64, DateTime<Utc>> = HashMap::new();
        for row in replies {
            let date: Option<DateTime<Utc>> = row.get("date");
            let internal_date: Option<DateTime<Utc>> = row.get("internal_date");
            let Some(arrived) = date.or(internal_date) else {
                continue;
            };
            let latest = newest.entry(row.get("id")).or_insert(arrived);
            *latest = arrived.max(*latest);
        }
        for (id, arrived) in newest {
            let under_reply = arrived - Duration::seconds(UNDER_REPLY_SECONDS);
            self.wake_snooze(id, BECAUSE_REPLY, under_reply).await?;
        }
        Ok(())
    }
}
