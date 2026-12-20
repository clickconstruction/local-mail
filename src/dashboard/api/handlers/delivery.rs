// SPDX-License-Identifier: MPL-2.0
//! Only explicit Send Later requests reach this proxy. No IMAP/SMTP credentials,
//! local OAuth grants, or general-purpose requests are forwarded.
use super::*;
use crate::dashboard::services::{CredentialEncryption, SendEmailRequest};
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Deserialize)]
pub(crate) struct Request {
    account_email: String,
    connection: Option<String>,
    endpoint: Option<String>,
    kind: Option<String>,
    code: Option<String>,
    details: Option<bool>,
    id: Option<i32>,
    send_at: Option<chrono::DateTime<chrono::Utc>>,
    request_id: Option<uuid::Uuid>,
    message: Option<SendEmailRequest>,
}

fn unavailable() -> ApiError {
    ApiError::ServiceUnavailable("Check the delivery server and Scheduled before retrying.".into())
}

fn invalid() -> ApiError {
    ApiError::BadRequest("Check your account, server address and pairing code.".into())
}

fn endpoint(raw: &str) -> Result<String, ApiError> {
    let url = url::Url::parse(raw.trim()).map_err(|_| invalid())?;
    if url.scheme() != "https" || url.host_str().is_none() || !url.username().is_empty()
        || url.password().is_some() || url.query().is_some() || url.fragment().is_some()
    {
        return Err(invalid());
    }
    Ok(url.to_string().trim_end_matches('/').to_string())
}

async fn call(base: &str, action: &str, token: Option<&str>, data: Value) -> Result<Value, ApiError> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build().map_err(|_| unavailable())?;
    let mut r = client.post(format!("{base}/{action}")).json(&data);
    if let Some(key) = token {
        r = r.bearer_auth(key);
    }
    let mut response = r.send().await.map_err(|_| unavailable())?;
    match response.status().as_u16() {
        200 => (),
        400 | 401 | 403 => return Err(invalid()),
        402 => return Err(ApiError::BadRequest("Check your subscription in Server.".into())),
        409 => return Err(ApiError::BadRequest("Check scheduled mail before changing this connection or message.".into())),
        _ => return Err(unavailable()),
    }
    let mut bytes = vec![];
    while let Some(chunk) = response.chunk().await.map_err(|_| unavailable())? {
        if bytes.len() + chunk.len() > 16 * 1024 * 1024 { return Err(unavailable()); }
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).map_err(|_| unavailable())
}

fn public_status(status: &Value, email: &str, kind: &str) -> Result<Value, ApiError> {
    if !status["email"].as_str().is_some_and(|s| s.eq_ignore_ascii_case(email))
        || status["mode"] != if kind == "cloud" { "cloud" } else { "self" }
    {
        return Err(invalid());
    }
    Ok(json!({"healthy": status["healthy"] == true, "active": status["active"] == true}))
}

fn reply(data: Value) -> HttpResponse {
    HttpResponse::Ok().insert_header(("Cache-Control", "no-store")).json(data)
}

pub(crate) async fn dispatch(
    state: Data<DashboardState>, action: web::Path<String>, body: web::Json<Request>,
) -> Result<HttpResponse, ApiError> {
    let req = body.into_inner();
    let email = req.account_email;
    let pool = &state.outbox_queue_service.pool;
    let row = sqlx::query_as::<_, (String,String,String,String)>(
        "SELECT connection_id,endpoint,kind,token FROM delivery_connections WHERE account_email=?"
    ).bind(&email).fetch_optional(pool).await.map_err(|_| unavailable())?;
    let action = action.as_str();
    if action == "config" {
        return Ok(reply(match row {
            Some((id,url,kind,_)) => json!({"connection": id,"endpoint": url,"kind": kind}),
            None => json!({}),
        }));
    }
    let encryption = CredentialEncryption::new();
    if !encryption.is_enabled() {
        return Err(ApiError::ServiceUnavailable("Enable local credential encryption before pairing.".into()));
    }
    let account = json!({"account_email": email});
    if action == "connect" {
        if row.is_some() { return Err(invalid()); }
        state.account_service.lock().await.get_account(&email).await.map_err(|_| invalid())?;
        let kind = req.kind.filter(|k| matches!(k.as_str(),"cloud"|"docker"|"supabase")).ok_or_else(invalid)?;
        let url = endpoint(&req.endpoint.ok_or_else(invalid)?)?;
        let code = req.code.ok_or_else(invalid)?;
        let token = if kind == "docker" && code.starts_with("smtp_") {
            code
        } else {
            let data = json!({"account_email":email,"code":code});
            call(&url,"pair",None,data).await?["token"].as_str().ok_or_else(invalid)?.to_owned()
        };
        if !(32..=160).contains(&token.len()) || !token.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
            return Err(invalid());
        }
        let status = call(&url,"status",Some(&token),account).await?;
        let public = public_status(&status,&email,&kind)?;
        // Bind the credential to this exact destination and mailbox, even if
        // a cached endpoint is changed outside the connection flow.
        let key = encryption.encrypt(&json!([email,url,kind,token]).to_string())
            .map_err(|_| unavailable())?;
        sqlx::query("INSERT INTO delivery_connections (account_email,connection_id,endpoint,kind,token) VALUES(?,?,?,?,?)")
            .bind(&email).bind(uuid::Uuid::new_v4().to_string()).bind(&url).bind(kind).bind(key)
            .execute(pool).await.map_err(|_| unavailable())?;
        return Ok(reply(public));
    }
    let (id,url,kind,key) = row.ok_or_else(invalid)?;
    if req.connection.as_ref()!=Some(&id) { return Err(invalid()); }
    let decrypted = encryption.decrypt(&key).map_err(|_| unavailable())?;
    let (saved_email, saved_url, saved_kind, token): (String,String,String,String) =
        serde_json::from_str(&decrypted).map_err(|_| unavailable())?;
    if email != saved_email || url != saved_url || kind != saved_kind { return Err(invalid()); }
    let data = match action {
        "status"|"checkout"|"portal"|"disconnect" => account,
        "list" => json!({"account_email":email,"details":req.details.unwrap_or(false)}),
        "cancel" => json!({"account_email":email,"id":req.id.filter(|id| *id>0).ok_or_else(invalid)?}),
        "schedule" => json!({"account_email":email,"message":req.message.ok_or_else(invalid)?,
            "request_id":req.request_id.ok_or_else(invalid)?,"send_at":req.send_at.ok_or_else(invalid)?,"replace":req.id}),
        _ => return Err(invalid()),
    };
    let result = call(&url, action, Some(&token), data).await?;
    match action {
        "disconnect" if result["removed"]==true => {
            sqlx::query("DELETE FROM delivery_connections WHERE connection_id=?")
                .bind(id).execute(pool).await.map_err(|_| unavailable())?;
            Ok(reply(json!({"removed":true})))
        }
        "status" => Ok(reply(public_status(&result,&email,&kind)?)),
        "checkout"|"portal" if kind=="cloud" => {
            let link=result["url"].as_str().ok_or_else(invalid)?;
            if !(link.starts_with("https://checkout.stripe.com/") || link.starts_with("https://billing.stripe.com/")) {
                return Err(invalid());
            }
            Ok(reply(json!({"url":link})))
        }
        "list" if result.is_array() => Ok(reply(result)),
        "schedule" if result["scheduled"]==true => Ok(reply(json!({"scheduled":true}))),
        "cancel" if result["removed"]==true => Ok(reply(json!({"removed":true}))),
        _ => Err(unavailable()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn server_requires_https_and_the_selected_mailbox() {
        assert_eq!(endpoint("https://example.test/sender/").unwrap(),"https://example.test/sender");
        for bad in ["http://example.test","https://example.test?x","https://a:b@example.test","file:///tmp","https://example.test/#other"] {
            assert!(endpoint(bad).is_err());
        }
        let status=json!({"email":"a@example.test","mode":"self","active":true,"healthy":true});
        assert!(public_status(&status,"a@example.test","docker").is_ok());
        assert!(public_status(&status,"a@example.test","cloud").is_err());
        assert!(public_status(&status,"b@example.test","docker").is_err());
    }
}
