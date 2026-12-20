// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Connecting this app to Todo Tooling: what is kept, what is refused, and that a
//! token never comes back out. Todo Tooling is the stand-in endpoint.

use super::mail_search::OWNER;
use super::*;
use crate::todo_tooling_stand_in::{with_stand_in, TOKEN};
use crate::vault_stand_in::{api, with_todo_tooling, EMAIL, PASSWORD};
use rustymail::dashboard::services::encryption::CredentialEncryption;
use rustymail::dashboard::services::todo_mirror::connection::{
    self, ConnectError, SetIn, TODO_TOOLING_APP,
};
use rustymail::dashboard::services::todo_mirror::{BoardError, NewCard, TaskBoard};
use rustymail::dashboard::services::vault::VaultError;

const URL_VAR: &str = "TODO_TOOLING_MCP_URL";
const TOKEN_VAR: &str = "TODO_TOOLING_TOKEN";

fn encryption() -> CredentialEncryption {
    CredentialEncryption::from_key_hex(&"ab".repeat(32)).unwrap()
}

fn settings_unset() {
    std::env::remove_var(URL_VAR);
    std::env::remove_var(TOKEN_VAR);
}

fn a_card() -> NewCard {
    NewCard {
        title: "Price the levelers".to_string(),
        ..Default::default()
    }
}

#[tokio::test]
#[serial]
async fn a_connection_is_kept_replaced_checked_and_forgotten() {
    let test_name = "app_connections_store";
    cleanup_test_db(test_name);
    let service = setup_service_with_account(test_name, OWNER).await;
    assert!(service
        .connection(TODO_TOOLING_APP)
        .await
        .unwrap()
        .is_none());

    service
        .save_connection(TODO_TOOLING_APP, "https://one.example/mcp", "ENC:v1:first")
        .await
        .unwrap();
    service
        .note_connection_checked(TODO_TOOLING_APP, Some("the token was not accepted"))
        .await
        .unwrap();
    let kept = service.connection(TODO_TOOLING_APP).await.unwrap().unwrap();
    assert_eq!(
        (kept.url.as_str(), kept.token.as_str()),
        ("https://one.example/mcp", "ENC:v1:first")
    );
    assert_eq!(
        kept.last_error.as_deref(),
        Some("the token was not accepted")
    );

    // Connecting again replaces the address and token and clears the old failure.
    service
        .save_connection(TODO_TOOLING_APP, "https://two.example/mcp", "ENC:v1:second")
        .await
        .unwrap();
    let replaced = service.connection(TODO_TOOLING_APP).await.unwrap().unwrap();
    assert_eq!(
        (replaced.url.as_str(), replaced.token.as_str()),
        ("https://two.example/mcp", "ENC:v1:second")
    );
    assert!(replaced.last_error.is_none() && replaced.checked_at.is_some());

    assert!(service.forget_connection(TODO_TOOLING_APP).await.unwrap());
    assert!(
        !service.forget_connection(TODO_TOOLING_APP).await.unwrap(),
        "there was none left"
    );
    assert!(service
        .connection(TODO_TOOLING_APP)
        .await
        .unwrap()
        .is_none());
    cleanup_test_db(test_name);
}

#[actix_web::test]
#[serial]
async fn connecting_tries_first_keeps_the_token_encrypted_and_never_gives_it_back() {
    let test_name = "app_connections_connect";
    cleanup_test_db(test_name);
    settings_unset();
    let service = setup_service_with_account(test_name, OWNER).await;
    let (url, seen, handle) = with_stand_in().await;

    let not_yet = connection::view(&service).await.unwrap();
    assert_eq!((not_yet.connected, not_yet.set_in), (false, None));
    assert!(!not_yet.paused, "nothing is kept to resume yet");
    assert_eq!(
        not_yet.url, "https://mcp.todotooling.com/mcp",
        "the address offered to start with"
    );
    assert!(connection::board(&service, &encryption()).await.is_none());

    // It is off until its owner turns it on, and cannot be connected before that.
    assert!(!not_yet.enabled);
    for detail in [
        "off this Mac",
        &not_yet.url,
        "title",
        "email subject unless you change it",
        "notes",
        "person",
        "dates",
        "folder",
        "qualities",
        "tags",
        "link back",
        "No email is sent",
    ] {
        assert!(not_yet.what_it_does.contains(detail), "missing {detail}");
    }
    let while_off = connection::connect(&service, &encryption(), &url, TOKEN).await;
    assert!(
        matches!(&while_off, Err(ConnectError::Invalid(why)) if why.contains("Turn Todo Tooling on")),
        "{while_off:?}"
    );
    assert!(seen.lock().unwrap().requests.is_empty());
    connection::turn(&service, true).await.unwrap();
    assert!(connection::view(&service).await.unwrap().enabled);

    // What cannot work is refused before anything is sent or kept.
    let no_token = connection::connect(&service, &encryption(), &url, "  ").await;
    assert!(
        matches!(no_token, Err(ConnectError::Invalid(_))),
        "{no_token:?}"
    );
    let in_the_open =
        connection::connect(&service, &encryption(), "http://todo.example/mcp", TOKEN).await;
    assert!(
        matches!(in_the_open, Err(ConnectError::Invalid(_))),
        "{in_the_open:?}"
    );
    let wrong = connection::connect(&service, &encryption(), &url, "another-token").await;
    assert!(
        matches!(&wrong, Err(ConnectError::Refused(BoardError::Refused(_)))),
        "{wrong:?}"
    );
    assert!(service
        .connection(TODO_TOOLING_APP)
        .await
        .unwrap()
        .is_none());

    // A good token connects; it is kept encrypted and no card was touched to try it.
    connection::connect(
        &service,
        &encryption(),
        &format!(" {url} "),
        &format!("{TOKEN}\n"),
    )
    .await
    .unwrap();
    let kept = service.connection(TODO_TOOLING_APP).await.unwrap().unwrap();
    assert!(
        kept.token.starts_with("ENC:v1:") && !kept.token.contains(TOKEN),
        "{}",
        kept.token
    );
    assert_eq!(kept.url, url);
    assert!(seen
        .lock()
        .unwrap()
        .requests
        .iter()
        .all(|request| request.0 != "tools/call"));
    let view = connection::view(&service).await.unwrap();
    assert_eq!(
        (view.connected, view.set_in, view.url.as_str()),
        (true, Some(SetIn::Dashboard), url.as_str())
    );
    assert!(view.what_it_does.contains(&url));
    assert!(!view.what_it_does.contains(&not_yet.url));
    let shown = serde_json::to_string(&view).unwrap();
    assert!(
        !shown.contains(TOKEN) && !shown.contains("ENC:") && !shown.contains("token"),
        "{shown}"
    );

    // The mirror reaches Todo Tooling through the kept connection.
    let board = connection::board(&service, &encryption()).await.unwrap();
    assert_eq!(
        board.create(&a_card()).await.unwrap().title,
        "Price the levelers"
    );

    // A mistyped token later does not replace the working connection.
    let mistyped = connection::connect(&service, &encryption(), &url, "another-token").await;
    assert!(mistyped.is_err());
    assert_eq!(
        service
            .connection(TODO_TOOLING_APP)
            .await
            .unwrap()
            .unwrap()
            .token,
        kept.token
    );
    connection::test(&service, &encryption()).await.unwrap();

    // Out of reach: the test says so and the screen shows it, still connected.
    handle.stop(true).await;
    let down = connection::test(&service, &encryption()).await;
    assert!(
        matches!(down, Err(ConnectError::Refused(BoardError::Unreachable(_)))),
        "{down:?}"
    );
    let failing = connection::view(&service).await.unwrap();
    assert!(failing.connected);
    assert!(failing
        .last_error
        .unwrap()
        .starts_with("Todo Tooling could not be reached"));

    // Turned off: the connection is kept but not used, and nothing more is sent.
    connection::turn(&service, false).await.unwrap();
    let off = connection::view(&service).await.unwrap();
    assert_eq!(off.url, url);
    assert!(off.what_it_does.contains(&url));
    assert_eq!(
        (off.enabled, off.connected, off.set_in),
        (false, false, None)
    );
    assert!(connection::board(&service, &encryption()).await.is_none());
    assert!(service
        .connection(TODO_TOOLING_APP)
        .await
        .unwrap()
        .is_some());
    // Turned on again, the same connection is back without the token being asked for.
    connection::turn(&service, true).await.unwrap();
    let back = connection::view(&service).await.unwrap();
    assert_eq!(
        (back.enabled, back.connected, back.set_in),
        (true, true, Some(SetIn::Dashboard))
    );
    assert!(connection::board(&service, &encryption()).await.is_some());

    // Disconnected: the token is gone and the mirror is off.
    service.forget_connection(TODO_TOOLING_APP).await.unwrap();
    assert!(!connection::view(&service).await.unwrap().connected);
    assert!(connection::board(&service, &encryption()).await.is_none());
    let nothing_to_test = connection::test(&service, &encryption()).await;
    assert!(
        matches!(nothing_to_test, Err(ConnectError::Invalid(_))),
        "{nothing_to_test:?}"
    );
    cleanup_test_db(test_name);
}

#[actix_web::test]
#[serial]
async fn the_servers_settings_connect_it_until_the_screen_does() {
    let test_name = "app_connections_settings";
    cleanup_test_db(test_name);
    let service = setup_service_with_account(test_name, OWNER).await;
    let (url, _seen, handle) = with_stand_in().await;
    std::env::set_var(URL_VAR, &url);
    std::env::set_var(TOKEN_VAR, TOKEN);

    let from_settings = connection::view(&service).await.unwrap();
    assert_eq!(
        (from_settings.connected, from_settings.set_in),
        (true, Some(SetIn::Settings))
    );
    assert_eq!(from_settings.url, url);
    assert!(from_settings.what_it_does.contains(&url));
    assert!(
        from_settings.enabled,
        "naming it in the settings is turning it on"
    );
    assert!(!service.app_is_on(TODO_TOOLING_APP).await.unwrap());
    connection::test(&service, &encryption()).await.unwrap();

    // A connection made on the screen comes first, and turns the screen's switch on.
    connection::connect(&service, &encryption(), &url, TOKEN)
        .await
        .unwrap();
    assert_eq!(
        connection::view(&service).await.unwrap().set_in,
        Some(SetIn::Dashboard)
    );
    assert!(service.app_is_on(TODO_TOOLING_APP).await.unwrap());

    // If the saved token becomes unreadable, the settings address must not
    // silently receive entries meant for the address on the screen.
    let saved_url = "https://saved.example/mcp";
    service
        .save_connection(TODO_TOOLING_APP, saved_url, "ENC:v1:invalid")
        .await
        .unwrap();
    let saved = connection::view(&service).await.unwrap();
    assert!(saved.what_it_does.contains(saved_url));
    assert!(!saved.what_it_does.contains(&url));
    assert!(connection::board(&service, &encryption()).await.is_none());

    settings_unset();
    handle.stop(true).await;
    cleanup_test_db(test_name);
}

#[tokio::test]
#[serial]
async fn an_app_is_off_until_turned_on_and_stays_as_it_was_left() {
    let test_name = "app_switches_store";
    cleanup_test_db(test_name);
    let service = setup_service_with_account(test_name, OWNER).await;
    assert!(
        !service.app_is_on(TODO_TOOLING_APP).await.unwrap(),
        "off by default"
    );
    service.turn_app(TODO_TOOLING_APP, true).await.unwrap();
    assert!(service.app_is_on(TODO_TOOLING_APP).await.unwrap());
    service.turn_app(TODO_TOOLING_APP, true).await.unwrap();
    assert!(service.app_is_on(TODO_TOOLING_APP).await.unwrap());
    service.turn_app(TODO_TOOLING_APP, false).await.unwrap();
    assert!(!service.app_is_on(TODO_TOOLING_APP).await.unwrap());
    assert!(
        !service.app_is_on("another_app").await.unwrap(),
        "one app's switch is not another's"
    );
    cleanup_test_db(test_name);
}

#[actix_web::test]
#[serial]
async fn signing_in_makes_this_computer_a_token_and_connects_with_it() {
    let test_name = "app_connections_sign_in";
    cleanup_test_db(test_name);
    settings_unset();
    let service = setup_service_with_account(test_name, OWNER).await;
    let (board_url, seen, board_handle) = with_stand_in().await;
    let (api_url, kept, api_handle) = with_todo_tooling().await;
    let todo_tooling = api(&api_url);
    // Where the cards go, without a token of the settings' own.
    std::env::set_var(URL_VAR, &board_url);
    const COMPUTER: &str = "the study Mac";

    // Off, nothing is sent: not even the email and password.
    let while_off = connection::connect_by_signing_in(
        &service,
        &encryption(),
        &todo_tooling,
        EMAIL,
        PASSWORD,
        COMPUTER,
    )
    .await;
    assert!(
        matches!(&while_off, Err(ConnectError::Invalid(why)) if why.contains("Turn Todo Tooling on")),
        "{while_off:?}"
    );
    assert_eq!(kept.lock().unwrap().sessions_made, 0);
    connection::turn(&service, true).await.unwrap();

    // A wrong password makes no token and keeps nothing.
    let wrong = connection::connect_by_signing_in(
        &service,
        &encryption(),
        &todo_tooling,
        EMAIL,
        "wrong",
        COMPUTER,
    )
    .await;
    assert!(
        matches!(&wrong, Err(ConnectError::SignIn(VaultError::Refused(_)))),
        "{wrong:?}"
    );
    assert!(kept.lock().unwrap().tokens.is_empty());

    // A token the cards' address will not take is taken back out of Todo Tooling,
    // and the session is ended all the same.
    let not_taken = connection::connect_by_signing_in(
        &service,
        &encryption(),
        &todo_tooling,
        EMAIL,
        PASSWORD,
        COMPUTER,
    )
    .await;
    assert!(
        matches!(
            &not_taken,
            Err(ConnectError::Refused(BoardError::Refused(_)))
        ),
        "{not_taken:?}"
    );
    {
        let kept = kept.lock().unwrap();
        assert_eq!(kept.sessions_made, 1);
        assert!(kept.tokens.is_empty(), "the token was left behind");
        assert!(kept.open_sessions.is_empty(), "the session was left open");
    }
    assert!(service
        .connection(TODO_TOOLING_APP)
        .await
        .unwrap()
        .is_none());

    // Signing in connects: the token is this computer's own, of the kind the
    // cards need, named for the computer, and kept encrypted here.
    seen.lock().unwrap().accepts_made_tokens = true;
    connection::connect_by_signing_in(
        &service,
        &encryption(),
        &todo_tooling,
        &format!(" {EMAIL} "),
        PASSWORD,
        COMPUTER,
    )
    .await
    .unwrap();
    {
        let kept = kept.lock().unwrap();
        assert_eq!(kept.tokens.len(), 1);
        assert_eq!(
            kept.scopes.values().collect::<Vec<_>>(),
            vec!["full"],
            "the kind of token the cards need"
        );
        assert_eq!(
            kept.token_names.last().map(String::as_str),
            Some("Local Mail task cards on the study Mac")
        );
        assert!(kept.open_sessions.is_empty(), "the session was left open");
    }
    let stored = service.connection(TODO_TOOLING_APP).await.unwrap().unwrap();
    assert!(
        stored.token.starts_with("ENC:v1:") && !stored.token.contains("tt_"),
        "{}",
        stored.token
    );
    assert_eq!(stored.url, board_url);
    let view = connection::view(&service).await.unwrap();
    assert_eq!(
        (view.connected, view.set_in, view.signs_in),
        (true, Some(SetIn::Dashboard), true)
    );
    assert!(view.summary.contains("Todo Tooling board"));
    assert!(view.summary.contains("The email itself is not sent"));

    // Turned off, the connection is kept for turning back on, and says so.
    connection::turn(&service, false).await.unwrap();
    let paused = connection::view(&service).await.unwrap();
    assert_eq!(
        (paused.enabled, paused.connected, paused.paused),
        (false, false, true)
    );
    connection::turn(&service, true).await.unwrap();
    assert!(!connection::view(&service).await.unwrap().paused);
    let shown = serde_json::to_string(&view).unwrap();
    assert!(
        !shown.contains("tt_") && !shown.contains(PASSWORD) && !shown.contains("ENC:"),
        "{shown}"
    );

    // The mirror reaches Todo Tooling with the token that was made.
    let board = connection::board(&service, &encryption()).await.unwrap();
    assert_eq!(
        board.create(&a_card()).await.unwrap().title,
        "Price the levelers"
    );

    settings_unset();
    board_handle.stop(true).await;
    api_handle.stop(true).await;
    cleanup_test_db(test_name);
}
