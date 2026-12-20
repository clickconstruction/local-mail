// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Read-only, account-scoped lookups for the message reader.
use super::*;
use serde_json::{json, Value};

#[derive(Deserialize)]
pub struct HeaderRequest {
    account_id: String,
    folder: String,
    uid: u32,
    message_id: String,
}

fn bare_id(id: &str) -> &str {
    id.trim().trim_start_matches('<').trim_end_matches('>')
}

// A UID may have been reused since the last sync. Only show verified headers.
fn verified_headers(raw: &[u8], expected: &str) -> Option<Value> {
    if raw.len() > 1024 * 1024 || bare_id(expected).is_empty() {
        return None;
    }
    let block = raw.split_inclusive(|&b| b == b'\n')
        .take_while(|line| *line != b"\r\n" && *line != b"\n")
        .map(|line| line.len()).sum::<usize>();
    let headers = &raw[..block];
    let parsed = mail_parser::MessageParser::default().parse(headers)?;
    if bare_id(parsed.message_id()?) != bare_id(expected) {
        return None;
    }
    let to: Vec<_> = parsed.all_to().flat_map(|list| list.iter())
        .filter_map(|a| a.address()).collect();
    let cc: Vec<_> = parsed.all_cc().flat_map(|list| list.iter())
        .filter_map(|a| a.address()).collect();
    let bcc: Vec<_> = parsed.all_bcc().flat_map(|list| list.iter())
        .filter_map(|a| a.address()).collect();
    let reply_to: Vec<_> = parsed.reply_to().into_iter().flat_map(|list| list.iter())
        .filter_map(|a| a.address()).collect();
    Some(json!({
        "raw": String::from_utf8_lossy(headers),
        "to": to, "cc": cc, "bcc": bcc, "reply_to": reply_to,
    }))
}

pub async fn message_headers(
    state: Data<DashboardState>,
    request: web::Json<HeaderRequest>,
) -> Result<impl Responder, ApiError> {
    let account = validate_account_exists(&request.account_id, &state).await?;
    let unavailable = || ApiError::NotFound("Original headers unavailable for this message".into());
    let cached = state.cache_service
        .get_email_by_uid_for_account(&request.folder, request.uid, &account)
        .await.map_err(|_| unavailable())?.ok_or_else(unavailable)?;
    let id = cached.message_id.as_deref().map(bare_id).ok_or_else(unavailable)?;
    if id.is_empty() || id != bare_id(&request.message_id) {
        return Err(unavailable());
    }
    let raw = tokio::time::timeout(std::time::Duration::from_secs(15),
        state.email_service.message_headers(&account, &request.folder, request.uid))
        .await.ok().and_then(Result::ok).flatten();
    let headers = raw.as_deref().and_then(|bytes| verified_headers(bytes, id));
    // SMTP generally removes Bcc. Keep a local submission record separate from the wire headers.
    let mut submitted = None;
    if cached.from_address.as_deref().is_some_and(|a| a.eq_ignore_ascii_case(&account)) {
        if let Some(pool) = &state.cache_service.db_pool {
            submitted = sqlx::query_scalar::<_, String>(
                "SELECT bcc_addresses FROM outbox_queue WHERE account_email = ?
                 AND message_id IN (?, ?) AND smtp_sent = 1 AND bcc_addresses IS NOT NULL LIMIT 1")
                .bind(&account).bind(id).bind(format!("<{id}>"))
                .fetch_optional(pool).await.ok().flatten()
                .and_then(|data| serde_json::from_str::<Vec<String>>(&data).ok());
        }
    }
    Ok(HttpResponse::Ok().insert_header(("Cache-Control", "no-store"))
        .json(json!({"headers": headers, "sent_bcc": submitted})))
}

#[derive(Deserialize)]
pub struct ContactRequest {
    account_id: String,
    address: String,
    sent: bool,
    sent_folder: Option<String>,
    offset: u32,
}

const PAGE: usize = 20;

async fn correspondence(pool: &sqlx::SqlitePool, request: &ContactRequest) -> Result<Value, sqlx::Error> {
    // Match entire mailboxes, never substrings, body mentions or similarly named contacts.
    let mut rows = sqlx::query_as::<_, (i64, String, Option<String>, Option<String>, Option<chrono::DateTime<chrono::Utc>>)>(
        "SELECT e.uid, f.name, e.message_id, e.subject, COALESCE(e.date, e.internal_date)
         FROM emails e JOIN folders f ON f.id = e.folder_id
         WHERE f.account_id = ?1 AND (
           (?2 = 0 AND e.from_address = ?3 COLLATE NOCASE)
           OR (?2 = 1 AND f.name = ?4 AND (
             EXISTS (SELECT 1 FROM json_each(e.to_addresses) WHERE value = ?3 COLLATE NOCASE)
             OR EXISTS (SELECT 1 FROM json_each(e.cc_addresses) WHERE value = ?3 COLLATE NOCASE)
           )))
         ORDER BY COALESCE(e.date, e.internal_date) DESC, e.id DESC LIMIT ?5 OFFSET ?6")
        .bind(&request.account_id).bind(request.sent).bind(&request.address)
        .bind(&request.sent_folder).bind((PAGE + 1) as i64).bind(i64::from(request.offset))
        .fetch_all(pool).await?;
    let more = rows.len() > PAGE;
    rows.truncate(PAGE);
    let messages: Vec<_> = rows.into_iter().map(|(uid,folder,message_id,subject,date)|
        json!({ "uid": uid, "folder": folder, "message_id": message_id, "subject": subject, "date": date })
    ).collect();
    Ok(json!({ "messages": messages, "more": more }))
}

pub async fn contact_mail(
    state: Data<DashboardState>,
    request: web::Json<ContactRequest>,
) -> Result<impl Responder, ApiError> {
    validate_account_exists(&request.account_id, &state).await?;
    let error = || ApiError::InternalError("Could not read cached correspondence".into());
    let pool = state.cache_service.db_pool.as_ref().ok_or_else(error)?;
    let page = correspondence(pool, &request).await.map_err(|_| error())?;
    Ok(HttpResponse::Ok().insert_header(("Cache-Control", "no-store")).json(page))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn message_people_headers() {
        let raw = b"Message-ID: <one@test>\r\nBcc: One <one@ex.test>,\r\n two@ex.test\r\nReply-To: reply@ex.test\r\n\r\nPRIVATE BODY";
        let view = verified_headers(raw, "one@test").unwrap();
        assert_eq!(view["bcc"], json!(["one@ex.test", "two@ex.test"]));
        assert_eq!(view["reply_to"], json!(["reply@ex.test"]));
        assert!(!view["raw"].as_str().unwrap().contains("PRIVATE BODY"));
        assert!(verified_headers(raw, "other").is_none());
        assert!(verified_headers(raw, "").is_none());
        let omitted = verified_headers(b"Message-ID: <one@test>\r\n\r\n", "<one@test>").unwrap();
        assert_eq!(omitted["bcc"], json!([]));
    }

    #[test]
    fn message_people_recipients_from_original_headers() {
        let raw = concat!(
            "Message-ID: <summary@test>\r\n",
            "To: \"Reed, Morgan\" <morgan@example.test>,\r\n alex@example.test\r\n",
            "Cc: Team: pat@example.test, kim@example.test;\r\n",
            "Cc: jay@example.test\r\n",
            "Bcc: sam@example.test\r\n",
        );
        let view = verified_headers(raw.as_bytes(), "summary@test").unwrap();
        assert_eq!(view["raw"], raw);
        assert_eq!(view["to"], json!(["morgan@example.test", "alex@example.test"]));
        assert_eq!(view["cc"], json!(["pat@example.test", "kim@example.test", "jay@example.test"]));
        assert_eq!(view["bcc"], json!(["sam@example.test"]));
        let hidden = verified_headers(
            b"Message-ID: <summary@test>\r\nTo: undisclosed-recipients:;\r\n\r\nCc: body@test",
            "summary@test",
        ).unwrap();
        for key in ["to", "cc", "bcc"] {
            assert_eq!(hidden[key], json!([]));
        }
    }

    #[tokio::test]
    async fn message_people_exact_scope() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new().max_connections(1)
            .connect("sqlite::memory:").await.unwrap();
        sqlx::raw_sql(r#"
            CREATE TABLE folders (id, name, account_id);
            CREATE TABLE emails (id, folder_id, uid, message_id, subject, date, internal_date, from_address, to_addresses, cc_addresses);
            INSERT INTO folders VALUES (1,'Sent','me'), (2,'Sent','other'), (3,'Inbox','me');
            INSERT INTO emails VALUES (1,1,1,NULL,'yes',NULL,NULL,'me','[]','["Pat@test"]'),
                (2,2,2,NULL,'wrong account',NULL,NULL,'other','["pat@test"]','[]'),
                (3,1,3,NULL,'partial',NULL,NULL,'me','["otherpat@test"]','[]'),
                (4,3,4,NULL,'received',NULL,NULL,'pat@test','["me"]','[]');
        "#).execute(&pool).await.unwrap();
        let mut req = ContactRequest {account_id:"me".into(), address:"pat@test".into(),
            sent:true, sent_folder:Some("Sent".into()), offset:0};
        for (sent, expected) in [(true, 1), (false, 4)] {
            req.sent = sent;
            let page = correspondence(&pool, &req).await.unwrap();
            assert_eq!(page["messages"].as_array().unwrap().len(), 1);
            assert_eq!(page["messages"][0]["uid"], expected);
        }
    }
}
