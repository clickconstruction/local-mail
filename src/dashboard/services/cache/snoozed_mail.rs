// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The Inbox as snooze shows it: without the mail that is asleep, and with the mail
//! that came back sorted by when it did. And the Snoozed list itself.

use super::*;

/// Every column a listed email is decoded from (`decode_list_email`).
const LISTED_COLUMNS: &str = "e.id, e.folder_id, e.uid, e.message_id, e.subject, e.from_address, \
    e.from_name, e.to_addresses, e.cc_addresses, e.date, e.internal_date, e.size, e.flags, \
    e.body_text, e.body_html, e.cached_at, e.has_attachments, e.in_reply_to, \
    e.references_header, e.attachment_parts";

/// How snoozed mail changes the Inbox's count of unread mail.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SnoozeUnseen {
    /// Unread mail that is asleep: not counted until it is back.
    pub asleep_unread: i32,
    /// Read mail that is back and not opened since: counted until it is.
    pub back_read: i32,
}

impl SnoozeUnseen {
    /// The server's count of unread Inbox mail, as the Inbox here shows it.
    pub fn apply(&self, unseen: i32) -> i32 {
        (unseen - self.asleep_unread + self.back_read).max(0)
    }
}

impl CacheService {
    /// A page of the Inbox, newest first, where a mail back from snooze is as new
    /// as its return and a mail that is asleep is left out.
    pub async fn inbox_emails_awake(
        &self,
        account_id: &str,
        limit: usize,
        offset: usize,
    ) -> Result<Vec<CachedEmail>, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let rows = sqlx::query(sqlx::AssertSqlSafe(format!(
            "SELECT {LISTED_COLUMNS}
             FROM emails e JOIN folders f ON f.id = e.folder_id
             LEFT JOIN snoozes s ON s.account_id = f.account_id AND s.message_id = e.message_id
             WHERE f.account_id = ? AND f.name = 'INBOX' COLLATE NOCASE
               AND (s.id IS NULL OR s.returned_at IS NOT NULL)
             ORDER BY COALESCE(s.returned_at, e.date, e.internal_date) DESC, e.uid DESC
             LIMIT ? OFFSET ?"
        )))
        .bind(account_id)
        .bind(limit as i64)
        .bind(offset as i64)
        .fetch_all(pool)
        .await?;
        Ok(rows.into_iter().map(Self::decode_list_email).collect())
    }

    /// How many mails the Inbox shows: all of it but what is asleep.
    pub async fn count_inbox_emails_awake(&self, account_id: &str) -> Result<i64, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let count = sqlx::query_scalar::<_, i64>(
            "SELECT COUNT(*)
             FROM emails e JOIN folders f ON f.id = e.folder_id
             LEFT JOIN snoozes s ON s.account_id = f.account_id AND s.message_id = e.message_id
             WHERE f.account_id = ? AND f.name = 'INBOX' COLLATE NOCASE
               AND (s.id IS NULL OR s.returned_at IS NOT NULL)",
        )
        .bind(account_id)
        .fetch_one(pool)
        .await?;
        Ok(count)
    }

    /// The Snoozed list: the mail that is asleep, soonest back first.
    pub async fn snoozed_emails(&self, account_id: &str) -> Result<Vec<CachedEmail>, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let rows = sqlx::query(sqlx::AssertSqlSafe(format!(
            "SELECT {LISTED_COLUMNS}
             FROM snoozes s
             JOIN folders f ON f.account_id = s.account_id AND f.name = 'INBOX' COLLATE NOCASE
             JOIN emails e ON e.folder_id = f.id AND e.message_id = s.message_id
             WHERE s.account_id = ? AND s.returned_at IS NULL
             GROUP BY s.id
             ORDER BY s.wake_at, s.id"
        )))
        .bind(account_id)
        .fetch_all(pool)
        .await?;
        Ok(rows.into_iter().map(Self::decode_list_email).collect())
    }

    /// How the account's snoozed mail changes the Inbox's count of unread mail.
    pub async fn snooze_unseen(&self, account_id: &str) -> Result<SnoozeUnseen, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let row = sqlx::query(
            r#"SELECT
                 COALESCE(SUM(s.returned_at IS NULL
                              AND e.flags NOT LIKE '%"Seen"%'), 0) AS asleep_unread,
                 COALESCE(SUM(s.returned_at IS NOT NULL AND s.seen_at IS NULL
                              AND e.flags LIKE '%"Seen"%'), 0) AS back_read
               FROM snoozes s
               JOIN folders f ON f.account_id = s.account_id AND f.name = 'INBOX' COLLATE NOCASE
               JOIN emails e ON e.folder_id = f.id AND e.message_id = s.message_id
               WHERE s.account_id = ?"#,
        )
        .bind(account_id)
        .fetch_one(pool)
        .await?;
        Ok(SnoozeUnseen {
            asleep_unread: row.get("asleep_unread"),
            back_read: row.get("back_read"),
        })
    }
}
