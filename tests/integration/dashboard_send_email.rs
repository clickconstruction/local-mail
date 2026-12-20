// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! POST /api/dashboard/emails/send, end to end against the real route. The
//! route checks the request and queues the message in the Outbox for the
//! background worker; it never talks to an SMTP server itself. So each test
//! reads the queue back: a valid request queues exactly the message asked
//! for, and an invalid one queues nothing.

use super::mcp_http::{cleanup_test_db, create_test_dashboard_state, setup_test_env};
use actix_web::{test, web, App};
use rustymail::dashboard::services::{DashboardState, OutboxQueueItem, OutboxStatus};
use serde_json::{json, Value};
use serial_test::serial;

const SENDER: &str = "sender@example.test";

fn api_key() -> String {
    std::env::var("RUSTYMAIL_API_KEY").expect("setup_test_env sets RUSTYMAIL_API_KEY")
}

macro_rules! post {
    ($app:expr, $uri:expr, $body:expr) => {{
        let request = test::TestRequest::post()
            .uri($uri)
            .insert_header(("X-API-Key", api_key()))
            .set_json($body)
            .to_request();
        let response = test::call_service($app, request).await;
        let status = response.status().as_u16();
        let body: Value = test::read_body_json(response).await;
        (status, body)
    }};
}

/// The dashboard routes over a fresh test state with one sending account.
macro_rules! app_with_sender {
    ($test_name:expr) => {{
        setup_test_env();
        let state: web::Data<DashboardState> = create_test_dashboard_state($test_name).await;
        let app = test::init_service(
            App::new()
                .app_data(state.clone())
                .configure(rustymail::dashboard::api::init_routes),
        )
        .await;
        let (status, body) = post!(&app, "/api/dashboard/accounts", json!({
            "display_name": "Sender", "email_address": SENDER,
            "imap_host": "imap.example.test", "imap_port": 993, "imap_user": SENDER,
            "imap_pass": "pw", "imap_use_tls": true,
            "smtp_host": "smtp.example.test", "smtp_port": 587, "smtp_user": SENDER,
            "smtp_pass": "pw", "validate_connection": false
        }));
        assert_eq!(status, 200, "creating the sending account: {}", body);
        (app, state)
    }};
}

async fn queued(state: &web::Data<DashboardState>) -> Vec<OutboxQueueItem> {
    state
        .outbox_queue_service
        .get_by_account(SENDER)
        .await
        .expect("read the outbox queue")
}

#[actix_web::test]
#[serial]
async fn a_valid_message_is_queued_exactly_as_asked() {
    let name = "send_valid";
    let (app, state) = app_with_sender!(name);
    let (status, body) = post!(
        &app,
        &format!("/api/dashboard/emails/send?account_email={}", SENDER),
        json!({
            "to": ["to@example.test"],
            "cc": ["cc@example.test"],
            "bcc": ["bcc@example.test"],
            "subject": "Quarterly numbers",
            "body": "Plain text body",
            "body_html": "<p>HTML body</p>"
        })
    );
    assert_eq!(status, 200, "{}", body);
    assert_eq!(body["success"], true);

    let id = body["queue_id"].as_i64().unwrap();
    let check = || {
        test::TestRequest::get()
            .uri(&format!(
                "/api/dashboard/emails/send/{id}?account_email={SENDER}"
            ))
            .insert_header(("X-API-Key", api_key()))
            .to_request()
    };
    let status: String = test::call_and_read_body_json(&app, check()).await;
    assert_eq!(status, "pending");
    let items = queued(&state).await;
    assert_eq!(items.len(), 1, "exactly one message is queued");
    let item = &items[0];
    assert_eq!(item.to_addresses, vec!["to@example.test"]);
    assert_eq!(
        item.cc_addresses.as_deref(),
        Some(&["cc@example.test".to_string()][..])
    );
    assert_eq!(
        item.bcc_addresses.as_deref(),
        Some(&["bcc@example.test".to_string()][..])
    );
    assert_eq!(item.subject, "Quarterly numbers");
    assert_eq!(item.body_text, "Plain text body");
    assert_eq!(item.body_html.as_deref(), Some("<p>HTML body</p>"));
    assert!(
        matches!(item.status, OutboxStatus::Pending),
        "queued, not yet sent"
    );
    assert!(!item.smtp_sent, "the route itself sends nothing");

    let raw = String::from_utf8_lossy(&item.raw_email_bytes);
    assert!(
        raw.contains("Subject: Quarterly numbers"),
        "the built message has the subject"
    );
    assert!(
        raw.contains(SENDER),
        "the built message is from the chosen account"
    );
    assert!(
        !raw.contains("bcc@example.test"),
        "Bcc recipients are not written into the message"
    );
    cleanup_test_db(name);
}

#[actix_web::test]
#[serial]
async fn the_sending_account_must_be_named() {
    let name = "send_no_account";
    let (app, state) = app_with_sender!(name);
    let (status, _) = post!(
        &app,
        "/api/dashboard/emails/send",
        json!({
            "to": ["to@example.test"], "subject": "S", "body": "B"
        })
    );
    assert_eq!(status, 400, "without account_email the request is refused");
    assert!(queued(&state).await.is_empty(), "nothing is queued");
    cleanup_test_db(name);
}

#[actix_web::test]
#[serial]
async fn an_unknown_sending_account_is_not_found() {
    let name = "send_unknown_account";
    let (app, state) = app_with_sender!(name);
    let (status, body) = post!(
        &app,
        "/api/dashboard/emails/send?account_email=nobody@example.test",
        json!({
            "to": ["to@example.test"], "subject": "S", "body": "B"
        })
    );
    assert_eq!(status, 404, "{}", body);
    assert!(queued(&state).await.is_empty(), "nothing is queued");
    cleanup_test_db(name);
}

#[actix_web::test]
#[serial]
async fn invalid_addresses_are_refused_and_nothing_is_queued() {
    let name = "send_bad_addresses";
    let (app, state) = app_with_sender!(name);
    for (field, value) in [
        ("to", json!(["not an address"])),
        ("cc", json!(["also not"])),
        ("bcc", json!(["@nope"])),
    ] {
        let mut request = json!({"to": ["to@example.test"], "subject": "S", "body": "B"});
        request[field] = value;
        let (status, body) = post!(
            &app,
            &format!("/api/dashboard/emails/send?account_email={}", SENDER),
            request
        );
        assert_eq!(
            status, 400,
            "an invalid {} address is refused: {}",
            field, body
        );
    }
    assert!(queued(&state).await.is_empty(), "nothing is queued");
    cleanup_test_db(name);
}

#[actix_web::test]
#[serial]
async fn deleting_for_an_unknown_account_is_not_found() {
    // The account is looked up before any IMAP connection, so no mail is touched.
    let name = "delete_unknown_account";
    let (app, _state) = app_with_sender!(name);
    let (status, body) = post!(
        &app,
        "/api/dashboard/emails/delete",
        json!({
            "folder": "INBOX", "uids": [1], "account_email": "nobody@example.test"
        })
    );
    assert_eq!(status, 404, "{}", body);
    cleanup_test_db(name);
}

#[actix_web::test]
#[serial]
async fn scheduled_delivery_is_held_editable_account_scoped_and_cancellable() {
    use super::fake_imap_server::spawn_fake_imap;
    use super::fake_smtp_server::spawn_fake_smtp;
    use super::outbox_worker::register_imap_and_smtp_account;
    use rustymail::dashboard::services::OutboxWorker;
    use chrono::{Duration, Utc};

    setup_test_env();
    let name = "dashboard_schedule";
    let state = create_test_dashboard_state(name).await;
    let (imap_port, mailbox) = spawn_fake_imap(vec![]).await;
    for folder in ["Outbox", "Sent"] {
        mailbox.lock().unwrap().folders.insert(folder.into(), vec![]);
    }
    let (smtp_port, smtp) = spawn_fake_smtp(false).await;
    register_imap_and_smtp_account(&state, SENDER, imap_port, smtp_port).await;
    let worker = OutboxWorker::new(
        state.outbox_queue_service.clone(), state.smtp_service.clone(),
        state.imap_session_factory.clone(), state.account_service.clone(), state.cache_service.clone(),
    );
    let app = test::init_service(App::new().app_data(state.clone())
        .configure(rustymail::dashboard::api::init_routes)).await;
    let path = "/api/dashboard/emails/scheduled";
    let queue = &state.outbox_queue_service;
    let at = Utc::now() + Duration::hours(2);
    let mut req = json!({
        "request_id": uuid::Uuid::new_v4(), "account_email": SENDER,
        "send_at": Utc::now() - Duration::minutes(1),
        "message": {"subject":"Original", "to":["rcpt@example.test"], "body":"Test only",
          "cc":["copy@example.test"], "bcc":["blind@example.test"]}
    });
    assert_eq!(post!(&app, path, &req).0, 400);
    assert!(queued(&state).await.is_empty());
    req["send_at"] = json!(at);
    let (status, result) = post!(&app, path, &req);
    assert_eq!(status, 200, "{result}");
    let first = result["id"].as_i64().unwrap();
    assert_ne!(post!(&app, path, &req).0, 200);
    assert_eq!(queued(&state).await.len(), 1);
    assert_eq!(queue.submission_status(first, SENDER).await.unwrap(), Some(OutboxStatus::Scheduled));
    assert!(queue.scheduled_mail("other@example.test", true).await.unwrap().is_empty());
    assert!(!queue.cancel_scheduled("other@example.test", first).await.unwrap());
    assert!(state.account_service.lock().await.delete_account(SENDER).await.is_err());
    worker.process_next().await.unwrap();
    assert!(smtp.lock().unwrap().messages.is_empty());
    assert_eq!(queue.requeue_interrupted().await.unwrap(), 0);
    assert!(queue.get_next_pending().await.unwrap().is_none());
    req["request_id"] = json!(uuid::Uuid::new_v4());
    req["replace"] = json!(first);
    req["message"]["subject"] = json!("Edited");
    req["send_at"] = json!(at + Duration::minutes(10));
    let (status, result) = post!(&app, path, &req);
    assert_eq!(status, 200, "{result}");
    let id = result["id"].as_i64().unwrap();
    assert_ne!(first, id);
    assert_eq!(post!(&app, path, &req).0, 400);
    let get = test::TestRequest::get().uri(&format!("{path}?account_email={SENDER}&details=true"))
        .insert_header(("X-API-Key", api_key())).to_request();
    let listed: Value = test::call_and_read_body_json(&app, get).await;
    assert_eq!(listed[0]["message"]["subject"], "Edited");
    assert_eq!(listed[0]["message"]["bcc"][0], "blind@example.test");
    assert_eq!(queue.release_due(at).await.unwrap(), 0);
    req["request_id"] = json!(uuid::Uuid::new_v4());
    req["replace"] = Value::Null;
    let cancel_id = post!(&app, path, &req).1["id"].as_i64().unwrap();
    let del = test::TestRequest::delete().uri(&format!("{path}/{cancel_id}?account_email={SENDER}"))
        .insert_header(("X-API-Key", api_key())).to_request();
    assert_eq!(test::call_service(&app, del).await.status(), 204);
    assert_eq!(queue.release_due(at + Duration::minutes(10)).await.unwrap(), 1);
    assert_eq!(queue.release_due(at + Duration::days(1)).await.unwrap(), 0);
    assert!(!queue.cancel_scheduled(SENDER, id).await.unwrap());
    worker.process_next().await.unwrap();
    worker.process_next().await.unwrap();
    assert!(queue.scheduled_mail(SENDER, false).await.unwrap().is_empty());
    {
        let smtp = smtp.lock().unwrap();
        assert_eq!(smtp.messages.len(), 1);
        assert!(smtp.messages[0].contains("Subject: Edited"));
        assert!(!smtp.messages[0].contains("blind@example.test"));
        assert!(smtp.rcpt_to.iter().any(|r| r.contains("blind@example.test")));
    }
    cleanup_test_db(name);
}

#[cfg(target_os = "macos")]
#[actix_web::test]
#[serial]
async fn scheduled_sleep_is_opt_in_and_shared_until_the_last_delivery() {
    let name = "schedule_awake";
    let (app, state) = app_with_sender!(name);
    let queue = &state.outbox_queue_service;
    let path = "/api/dashboard/emails/scheduled";
    let mut req = json!({
        "request_id": uuid::Uuid::new_v4(), "account_email": SENDER,
        "send_at": chrono::Utc::now() + chrono::Duration::hours(1),
        "message": {"subject":"Sleep test", "to":["rcpt@example.test"], "body":"Test only"}
    });
    let first = post!(&app, path, &req).1["id"].as_i64().unwrap();
    assert!(!queue.awake_active().await);
    assert_eq!(queue.set_keep_awake("other@example.test", first, true).await.unwrap(), None);
    let toggle = test::TestRequest::put().uri(&format!("{path}/{first}/awake"))
        .insert_header(("X-API-Key", api_key()))
        .set_json(json!({"account_email": SENDER, "enabled":true})).to_request();
    let response: Value = test::call_and_read_body_json(&app, toggle).await;
    assert_eq!(response["awake_active"], true);
    assert_eq!(queue.scheduled_mail(SENDER, true).await.unwrap()[0]["keep_awake"], true);
    req["keep_awake"] = json!(true);
    req["request_id"] = json!(uuid::Uuid::new_v4());
    let second = post!(&app, path, &req).1["id"].as_i64().unwrap();
    assert!(queue.refresh_awake().await);
    assert!(queue.cancel_scheduled(SENDER, first).await.unwrap());
    assert!(queue.awake_active().await);
    queue.set_keep_awake(SENDER, second, false).await.unwrap();
    assert!(!queue.awake_active().await);
    queue.set_keep_awake(SENDER, second, true).await.unwrap();
    assert!(queue.cancel_scheduled(SENDER, second).await.unwrap());
    assert!(!queue.awake_active().await);
    for fail in [true, false] {
        req["request_id"] = json!(uuid::Uuid::new_v4());
        let id = post!(&app, path, &req).1["id"].as_i64().unwrap();
        queue.mark_sending(id).await.unwrap();
        assert!(queue.awake_active().await);
        if fail {
            queue.mark_failed(id, "simulated failure".into()).await.unwrap();
        } else {
            queue.mark_smtp_sent(id).await.unwrap();
        }
        assert!(!queue.awake_active().await);
        assert_eq!(queue.set_keep_awake(SENDER, id, true).await.unwrap(), None);
    }
    cleanup_test_db(name);
}

#[actix_web::test]
#[serial]
async fn server_delivery_is_separate_from_the_local_outbox() {
    let name = "delivery_isolated";
    let (app, state) = app_with_sender!(name);
    let body = json!({"account_email":SENDER});
    let base = "/api/dashboard/emails/delivery";
    let (status, setup) = post!(&app, &format!("{base}/config"), &body);
    assert_eq!(status, 200);
    assert_eq!(setup, json!({}));
    let request = json!({
        "account_email":SENDER,"connection":"stale",
        "send_at":chrono::Utc::now()+chrono::Duration::hours(2),
        "request_id":uuid::Uuid::new_v4(),
        "message":{"to":["test@example.test"],"body":"Test only","subject":"Server"}
    });
    assert_ne!(post!(&app, &format!("{base}/schedule"), request).0, 200);
    assert!(queued(&state).await.is_empty());
    cleanup_test_db(name);
}

#[actix_web::test]
#[serial]
async fn outbox_includes_unsent_mail_and_drops_it_at_smtp_acceptance() {
    let name = "outbox_folder";
    let (app, state) = app_with_sender!(name);
    let queue = &state.outbox_queue_service;
    let path = format!("/api/dashboard/emails/send?account_email={SENDER}");
    let mail = json!({"to":["to@example.test"],"subject":"Review","body":"Private","bcc":["hidden@example.test"]});
    let id = post!(&app, &path, &mail).1["queue_id"].as_i64().unwrap();
    let get = test::TestRequest::get()
        .uri(&format!("/api/dashboard/emails/scheduled?account_email={SENDER}&outbox=true"))
        .insert_header(("X-API-Key", api_key())).to_request();
    let summary: Value = test::call_and_read_body_json(&app, get).await;
    assert_eq!(summary[0]["scheduled"], false);
    assert_eq!(summary[0]["status"], "pending");
    assert!(summary[0]["at"].as_i64().unwrap() > 0);
    assert!(summary[0].get("message").is_none());
    assert!(queue.scheduled_mail(SENDER, true).await.unwrap().is_empty());
    assert!(queue.outbox("other@example.test", true, true).await.unwrap().is_empty());
    queue.mark_sending(id).await.unwrap();
    assert!(!queue.cancel_scheduled(SENDER, id).await.unwrap());
    assert_eq!(queue.outbox(SENDER, true, true).await.unwrap()[0]["status"], "sending");
    queue.mark_smtp_sent(id).await.unwrap();
    assert!(queue.outbox(SENDER, true, true).await.unwrap().is_empty());
    let failed = post!(&app, &path, &mail).1["queue_id"].as_i64().unwrap();
    queue.mark_failed(failed,"private failure detail".into()).await.unwrap();
    let list = queue.outbox(SENDER, true, true).await.unwrap();
    assert_eq!(list[0]["status"], "failed");
    assert!(!list[0].to_string().contains("private failure detail"));
    assert!(!queue.cancel_scheduled("other@example.test", failed).await.unwrap());
    assert!(queue.cancel_scheduled(SENDER, failed).await.unwrap());
    assert!(queue.outbox(SENDER, false, true).await.unwrap().is_empty());
    cleanup_test_db(name);
}
