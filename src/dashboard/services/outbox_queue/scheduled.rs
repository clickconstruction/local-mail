// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
use super::*;
use serde_json::{json, Value};
use sqlx::Row;

impl OutboxQueueService {
    // Replace in a single transaction. A concurrent release or cancellation wins
    // before this write lock or sees the new row with a different id afterwards.
    pub async fn schedule(
        &self,
        mut item: OutboxQueueItem,
        when: DateTime<Utc>,
        request_id: &str,
        replace: Option<i64>,
        keep_awake: bool,
        message: &crate::dashboard::services::SendEmailRequest,
    ) -> Result<Option<i64>, sqlx::Error> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        if when <= Utc::now() {
            return Ok(None);
        }
        if let Some(old) = replace {
            let deleted = sqlx::query(
                "DELETE FROM outbox_queue WHERE id=? AND account_email=? AND status='scheduled' AND smtp_sent=0",
            ).bind(old).bind(&item.account_email).execute(&mut *tx).await?;
            if deleted.rows_affected() != 1 {
                return Ok(None);
            }
        }
        item.status = OutboxStatus::Scheduled;
        let id = Self::insert(&mut tx, item).await?;
        sqlx::query("INSERT INTO scheduled_mail (queue_id, request_id, send_at_ms, in_reply_to, thread_refs) VALUES (?,?,?,?,?)")
            .bind(id).bind(request_id).bind(when.timestamp_millis())
            .bind(&message.in_reply_to).bind(&message.references)
            .execute(&mut *tx).await?;
        if keep_awake {
            sqlx::query("INSERT INTO scheduled_awake(queue_id) VALUES (?)")
                .bind(id).execute(&mut *tx).await?;
        }
        tx.commit().await?;
        self.refresh_awake().await;
        Ok(Some(id))
    }

    pub async fn release_due(&self, now: DateTime<Utc>) -> Result<u64, sqlx::Error> {
        Ok(sqlx::query(
            "UPDATE outbox_queue SET status='pending'
             WHERE status='scheduled' AND smtp_sent=0
             AND id IN (SELECT queue_id FROM scheduled_mail WHERE send_at_ms <= ?)",
        ).bind(now.timestamp_millis()).execute(&self.pool).await?.rows_affected())
    }

    pub async fn cancel_scheduled(&self, account: &str, id: i64) -> Result<bool, sqlx::Error> {
        let removed = sqlx::query(
            "DELETE FROM outbox_queue WHERE account_email=? AND id=? AND smtp_sent=0
             AND (status='failed' OR (status='scheduled' AND id IN (SELECT queue_id FROM scheduled_mail)))",
        ).bind(account).bind(id).execute(&self.pool).await?.rows_affected() == 1;
        if removed { self.refresh_awake().await; }
        Ok(removed)
    }

    pub async fn scheduled_mail(&self, account: &str, details: bool) -> Result<Vec<Value>, sqlx::Error> {
        self.outbox(account, details, false).await
    }

    // SMTP acceptance removes a message even while its Sent copy is being saved.
    // The lightweight folder count never needs to load recipients or message text.
    pub async fn outbox(&self, account: &str, details: bool, include_immediate: bool) -> Result<Vec<Value>, sqlx::Error> {
        let rows = sqlx::query(
            "SELECT q.id, q.status, q.retry_count, s.queue_id IS NOT NULL AS scheduled,
                COALESCE(s.send_at_ms, CAST(strftime('%s',q.created_at) AS INTEGER)*1000) AS send_at_ms,
                CASE WHEN ?2 THEN q.subject END AS subject,
                CASE WHEN ?2 THEN q.to_addresses END AS to_addresses,
                EXISTS(SELECT 1 FROM scheduled_awake a WHERE a.queue_id=q.id) AS keep_awake,
                CASE WHEN ?2 THEN q.body_text END AS body,
                CASE WHEN ?2 THEN q.body_html END AS html,
                CASE WHEN ?2 THEN q.cc_addresses END AS cc,
                CASE WHEN ?2 THEN q.bcc_addresses END AS bcc, CASE WHEN ?2 THEN s.in_reply_to END AS in_reply_to,
                CASE WHEN ?2 THEN s.thread_refs END AS thread_refs
             FROM outbox_queue q LEFT JOIN scheduled_mail s ON q.id=s.queue_id
             WHERE q.account_email=?1 AND q.smtp_sent=0 AND q.status IN ('scheduled','pending','sending','failed')
             AND (?3 OR s.queue_id IS NOT NULL)
             ORDER BY send_at_ms, q.id",
        ).bind(account).bind(details).bind(include_immediate).fetch_all(&self.pool).await?;
        let active = self.awake.lock().await.is_some();
        let mut messages = Vec::new();
        for row in rows {
            let addresses = |key: &str| -> Result<Vec<String>, sqlx::Error> {
                let data: Option<String> = row.try_get(key)?;
                serde_json::from_str(data.as_deref().unwrap_or("[]"))
                    .map_err(|err| sqlx::Error::Decode(Box::new(err)))
            };
            let keep_awake: bool = row.try_get("keep_awake")?;
            let mut summary = json!({
                "scheduled": row.try_get::<bool,_>("scheduled")?,
                "retry_count": row.try_get::<i64,_>("retry_count")?,
                "keep_awake": keep_awake,
                "awake_active": keep_awake && active,
                "id": row.try_get::<i64,_>("id")?,
                "status": row.try_get::<String,_>("status")?,
                "at": row.try_get::<i64,_>("send_at_ms")?,
            });
            if details {
                summary["message"] = json!({
                    "subject": row.try_get::<String,_>("subject")?,
                    "to": addresses("to_addresses")?, "cc": addresses("cc")?, "bcc": addresses("bcc")?,
                    "body": row.try_get::<String,_>("body")?,
                    "body_html": row.try_get::<Option<String>,_>("html")?,
                    "in_reply_to": row.try_get::<Option<String>,_>("in_reply_to")?,
                    "references": row.try_get::<Option<String>,_>("thread_refs")?,
                });
            }
            messages.push(summary);
        }
        Ok(messages)
    }
}
