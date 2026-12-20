// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Account sync end to end: two computers with their own encryption keys, in
//! step through a stand-in Todo Tooling that only ever holds what it is sent.

use super::vault_stand_in::{
    api, google_account, password_account, vault, with_todo_tooling, Computer, EMAIL, PASSWORD,
};
use rustymail::dashboard::services::vault::bundle::Bundle;
use rustymail::dashboard::services::vault::key;
use rustymail::dashboard::services::vault::registrations;
use rustymail::dashboard::services::vault::remote::{self, VaultRemote};
use rustymail::dashboard::services::vault::sign_in::make_token;
use rustymail::dashboard::services::vault::VaultError;
use serial_test::serial;
use sha2::{Digest, Sha256};

const PERSONAL: &str = "dana@example.test";
const WORK: &str = "dana@work.example.test";
const REFRESH_TOKEN: &str = "refresh-token-of-the-first-computer";
const WORK_PASSWORD: &str = "app-password-for-work";

async fn signed_in(url: &str, computer: &str) -> String {
    make_token(&api(url), EMAIL, PASSWORD, computer)
        .await
        .unwrap()
}

/// The first computer with two accounts, its recovery key made and one sync done.
async fn first_computer(url: &str) -> (Computer, String, String) {
    let first = Computer::new("a1").await;
    first.keep(google_account(PERSONAL, REFRESH_TOKEN)).await;
    first.keep(password_account(WORK, WORK_PASSWORD)).await;
    let token = signed_in(url, "first").await;
    let recovery_key = first
        .desk()
        .recovery_key(Some(&vault(url, &token)))
        .await
        .unwrap();
    first.desk().sync(&vault(url, &token), false).await.unwrap();
    (first, token, recovery_key)
}

#[actix_web::test]
#[serial]
async fn signing_in_makes_this_computer_a_token_and_keeps_no_session() {
    let (url, kept, server) = with_todo_tooling().await;

    let refused = make_token(&api(&url), EMAIL, "wrong", "first").await;
    assert!(matches!(refused, Err(VaultError::Refused(_))));
    assert!(kept.lock().unwrap().tokens.is_empty());

    let token = signed_in(&url, "the study Mac").await;

    {
        let kept = kept.lock().unwrap();
        assert!(token.starts_with("tt_") && token.len() > 40);
        assert_eq!(
            kept.token_names,
            vec!["Local Mail account sync on the study Mac"]
        );
        // The token reaches the vault and nothing else in Todo Tooling.
        assert!(kept.scopes.values().all(|scope| scope == "vault"));
        assert!(
            kept.open_sessions.is_empty(),
            "the session is ended at once"
        );
        // Todo Tooling is given the token's hash, never the token.
        assert!(kept.bodies.iter().all(|body| !body.contains(&token)));
    }
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn a_second_computer_gets_the_accounts_and_sign_ins_without_signing_in_to_them() {
    let (url, kept, server) = with_todo_tooling().await;
    let (first, _, recovery_key) = first_computer(&url).await;

    // What Todo Tooling holds can not be read there.
    let held = kept.lock().unwrap().vault.clone();
    let sealed = held.ciphertext.unwrap();
    assert_eq!(held.revision, 1);
    for secret in [REFRESH_TOKEN, WORK_PASSWORD, PERSONAL, WORK] {
        assert!(!sealed.contains(secret));
    }
    assert!(kept.lock().unwrap().bodies.iter().all(|body| {
        !body.contains(REFRESH_TOKEN)
            && !body.contains(&recovery_key.replace('-', "").to_lowercase())
    }));

    // The second computer: its own encryption key, its own token, the same recovery key.
    let second = Computer::new("b2").await;
    let token = signed_in(&url, "second").await;
    let remote = vault(&url, &token);
    second
        .desk()
        .enter_recovery_key(Some(&remote), &recovery_key)
        .await
        .unwrap();
    let report = second.desk().sync(&remote, false).await.unwrap();

    assert_eq!(report.added.len(), 2);
    assert!(!report.uploaded && report.problems.is_empty());
    let accounts = second.stored().await;
    let personal = accounts
        .iter()
        .find(|a| a.email_address == PERSONAL)
        .unwrap();
    let work = accounts.iter().find(|a| a.email_address == WORK).unwrap();
    assert_eq!(personal.oauth_refresh_token.as_deref(), Some(REFRESH_TOKEN));
    assert_eq!(personal.oauth_provider.as_deref(), Some("google"));
    assert_eq!(work.imap.password, WORK_PASSWORD);
    let default_here = second
        .accounts
        .lock()
        .await
        .default_account_address()
        .await
        .unwrap();
    assert_eq!(
        default_here,
        first
            .accounts
            .lock()
            .await
            .default_account_address()
            .await
            .unwrap()
    );
    // On disk they are encrypted with the second computer's own key.
    let on_disk = std::fs::read_to_string(&second.accounts_file).unwrap();
    assert!(on_disk.contains("ENC:v1:") && !on_disk.contains(REFRESH_TOKEN));

    // Syncing again, on either computer, changes nothing.
    let again = second.desk().sync(&remote, false).await.unwrap();
    assert!(again.added.is_empty() && again.updated.is_empty() && !again.uploaded);
    assert_eq!(kept.lock().unwrap().vault.revision, 1);
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn the_wrong_recovery_key_is_refused_and_nothing_is_taken() {
    let (url, _kept, server) = with_todo_tooling().await;
    let (_first, _, _) = first_computer(&url).await;
    let second = Computer::new("b2").await;
    let remote = vault(&url, &signed_in(&url, "second").await);

    let another_key = key::recovery_key(&key::generate());
    let refused = second
        .desk()
        .enter_recovery_key(Some(&remote), &another_key)
        .await;
    assert!(matches!(refused, Err(VaultError::WrongKey)));
    assert!(matches!(
        second
            .desk()
            .enter_recovery_key(Some(&remote), "ABCD-1234")
            .await,
        Err(VaultError::BadRecoveryKey)
    ));
    // With no key it can neither sync nor make a second vault key for the same vault.
    assert!(matches!(
        second.desk().sync(&remote, false).await,
        Err(VaultError::NoKey)
    ));
    assert!(matches!(
        second.desk().recovery_key(Some(&remote)).await,
        Err(VaultError::VaultExists)
    ));
    assert!(second.stored().await.is_empty());
    let noted = second.cache.vault_state().await.unwrap().last_error;
    assert!(noted.is_some_and(|error| error.contains("recovery key")));
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn a_change_on_one_computer_reaches_the_other_and_a_lost_race_is_run_again() {
    let (url, kept, server) = with_todo_tooling().await;
    let (first, first_token, recovery_key) = first_computer(&url).await;
    let second = Computer::new("b2").await;
    let remote = vault(&url, &signed_in(&url, "second").await);
    second
        .desk()
        .enter_recovery_key(Some(&remote), &recovery_key)
        .await
        .unwrap();
    second.desk().sync(&remote, false).await.unwrap();

    // The second computer gains an account and loses its first write to another's.
    second
        .keep(password_account("new@example.test", "third-password"))
        .await;
    kept.lock().unwrap().conflict_once = true;
    let report = second.desk().sync(&remote, false).await.unwrap();
    assert!(report.uploaded);
    assert_eq!(report.revision, 2);

    let report = first
        .desk()
        .sync(&vault(&url, &first_token), false)
        .await
        .unwrap();
    assert_eq!(report.added, vec!["new@example.test".to_string()]);
    assert_eq!(first.addresses().await, second.addresses().await);
    assert_eq!(first.cache.vault_state().await.unwrap().revision, 2);
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn removing_here_leaves_the_others_alone_and_removing_everywhere_does_not() {
    let (url, _kept, server) = with_todo_tooling().await;
    let (first, first_token, recovery_key) = first_computer(&url).await;
    let first_remote = vault(&url, &first_token);
    let second = Computer::new("b2").await;
    let remote = vault(&url, &signed_in(&url, "second").await);
    second
        .desk()
        .enter_recovery_key(Some(&remote), &recovery_key)
        .await
        .unwrap();
    second.desk().sync(&remote, false).await.unwrap();

    // Removed on the second computer only.
    second
        .accounts
        .lock()
        .await
        .delete_account(WORK)
        .await
        .unwrap();
    second.desk().sync(&remote, false).await.unwrap();
    first.desk().sync(&first_remote, false).await.unwrap();
    second.desk().sync(&remote, false).await.unwrap();
    assert_eq!(
        first.addresses().await,
        vec![PERSONAL.to_string(), WORK.to_string()]
    );
    assert_eq!(second.addresses().await, vec![PERSONAL.to_string()]);

    // Removed everywhere, from the second computer.
    second
        .desk()
        .forget_everywhere(&remote, PERSONAL)
        .await
        .unwrap();
    let here = second.desk().sync(&remote, false).await.unwrap();
    let there = first.desk().sync(&first_remote, false).await.unwrap();
    assert_eq!(here.removed, vec![PERSONAL.to_string()]);
    assert_eq!(there.removed, vec![PERSONAL.to_string()]);
    assert_eq!(first.addresses().await, vec![WORK.to_string()]);
    assert!(second.addresses().await.is_empty());
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn an_older_vault_put_back_is_refused() {
    let (url, kept, server) = with_todo_tooling().await;
    let (first, token, _) = first_computer(&url).await;
    let remote = vault(&url, &token);
    let old = kept.lock().unwrap().vault.clone();
    first
        .keep(password_account("new@example.test", "third-password"))
        .await;
    first.desk().sync(&remote, false).await.unwrap();
    assert_eq!(kept.lock().unwrap().vault.revision, 2);

    // The old row put back whole.
    kept.lock().unwrap().vault = old.clone();
    assert!(matches!(
        first.desk().sync(&remote, false).await,
        Err(VaultError::RolledBack)
    ));
    // The old bundle under the newest revision number.
    kept.lock().unwrap().vault.revision = 2;
    assert!(matches!(
        first.desk().sync(&remote, false).await,
        Err(VaultError::RolledBack)
    ));

    assert_eq!(
        first.addresses().await.len(),
        3,
        "nothing was taken from it"
    );
    assert_eq!(
        kept.lock().unwrap().vault.ciphertext,
        old.ciphertext,
        "and nothing written"
    );
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn a_deleted_vault_is_empty_and_its_revisions_carry_on() {
    let (url, kept, server) = with_todo_tooling().await;
    let (first, token, _) = first_computer(&url).await;
    let remote = vault(&url, &token);
    first.cache.turn_vault(true).await.unwrap();

    assert!(first.desk().delete_vault(&remote).await.unwrap());

    let after = remote.get().await.unwrap();
    assert_eq!((after.revision, after.ciphertext), (2, None));
    assert!(!first.cache.vault_state().await.unwrap().is_on);
    assert_eq!(first.addresses().await.len(), 2, "the accounts here stay");
    // Syncing again writes a new vault after the deleted one, not over revision 1.
    let report = first.desk().sync(&remote, false).await.unwrap();
    assert!(report.uploaded);
    assert_eq!(kept.lock().unwrap().vault.revision, 3);
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn accounts_move_by_encrypted_file_with_no_todo_tooling_at_all() {
    let first = Computer::new("a1").await;
    first.keep(google_account(PERSONAL, REFRESH_TOKEN)).await;
    assert!(matches!(
        first.desk().export().await,
        Err(VaultError::NoKey)
    ));
    let recovery_key = first.desk().recovery_key(None).await.unwrap();
    assert_eq!(first.desk().recovery_key(None).await.unwrap(), recovery_key);

    let file = first.desk().export().await.unwrap();
    assert!(file.starts_with("ENC:v1:") && !file.contains(REFRESH_TOKEN));

    let stranger = Computer::new("c3").await;
    stranger.desk().recovery_key(None).await.unwrap();
    assert!(matches!(
        stranger.desk().import(&file).await,
        Err(VaultError::WrongKey)
    ));

    let second = Computer::new("b2").await;
    second
        .desk()
        .enter_recovery_key(None, &recovery_key)
        .await
        .unwrap();
    let report = second.desk().import(&file).await.unwrap();
    assert_eq!(report.added, vec![PERSONAL.to_string()]);
    assert_eq!(
        second.stored().await[0].oauth_refresh_token.as_deref(),
        Some(REFRESH_TOKEN)
    );
    assert!(Bundle::open(&file, &key::from_recovery_key(&recovery_key).unwrap()).is_ok());
}

#[actix_web::test]
#[serial]
async fn a_sign_in_registration_travels_and_fills_in_where_there_is_none() {
    const VARS: [&str; 2] = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];
    let (url, _kept, server) = with_todo_tooling().await;
    std::env::set_var(VARS[0], "desktop-client.example.test");
    std::env::set_var(VARS[1], "desktop-client-secret");
    let (_first, _, recovery_key) = first_computer(&url).await;
    VARS.iter().for_each(|name| std::env::remove_var(name));

    let second = Computer::new("b2").await;
    let remote = vault(&url, &signed_in(&url, "second").await);
    second
        .desk()
        .enter_recovery_key(Some(&remote), &recovery_key)
        .await
        .unwrap();
    let report = second.desk().sync(&remote, false).await.unwrap();

    assert!(report.restart_needed);
    let arrived = registrations::saved(&second.cache, &second.desk().encryption).await;
    assert_eq!(
        arrived.google.unwrap().client_id,
        "desktop-client.example.test"
    );
    let stored = second
        .cache
        .vault_state()
        .await
        .unwrap()
        .registrations
        .unwrap();
    assert!(stored.starts_with("ENC:v1:") && !stored.contains("desktop-client-secret"));
    assert!(second.desk().status(true).await.unwrap().restart_needed);
    VARS.iter().for_each(|name| std::env::remove_var(name));
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn a_token_that_can_change_tasks_does_not_open_the_vault() {
    let (url, kept, server) = with_todo_tooling().await;
    let (_first, _, _) = first_computer(&url).await;
    // A full-access token of the same person, as another tool would hold.
    let full_access = "tt_a-full-access-token-given-to-another-tool";
    {
        let mut kept = kept.lock().unwrap();
        let hash = hex::encode(Sha256::digest(full_access.as_bytes()));
        kept.scopes.insert(hash.clone(), "full".to_string());
        kept.tokens.insert(hash, "the same person".to_string());
    }
    let other_tool = vault(&url, full_access);

    assert!(matches!(
        other_tool.get().await,
        Err(VaultError::Refused(_))
    ));
    assert!(matches!(
        other_tool
            .put(1, "ENC:v1:overwritten", "another tool")
            .await,
        Err(VaultError::Refused(_))
    ));
    assert!(matches!(
        other_tool.delete().await,
        Err(VaultError::Refused(_))
    ));
    {
        let kept = kept.lock().unwrap();
        assert_eq!(kept.vault.revision, 1, "the vault is as it was");
        assert!(kept.vault.ciphertext.is_some());
    }
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn the_vault_token_is_kept_encrypted_and_apart_from_the_task_card_token() {
    let (url, _kept, server) = with_todo_tooling().await;
    let computer = Computer::new("c3").await;
    let encryption = computer.desk().encryption;
    // A Todo Tooling connection for task cards is not a sign-in to account sync.
    computer
        .cache
        .save_connection(
            "todo_tooling",
            "https://mcp.example.test/mcp",
            "ENC:v1:cards",
        )
        .await
        .unwrap();
    assert!(remote::kept_token(&computer.cache, &encryption)
        .await
        .is_none());

    let token = signed_in(&url, "the study Mac").await;
    remote::keep_token(&computer.cache, &encryption, &token)
        .await
        .unwrap();

    let stored = computer.cache.vault_state().await.unwrap().token.unwrap();
    assert!(stored.starts_with("ENC:v1:") && !stored.contains(&token));
    assert_eq!(
        remote::kept_token(&computer.cache, &encryption).await,
        Some(token)
    );
    let cards = computer.cache.connection("todo_tooling").await.unwrap();
    assert_eq!(cards.unwrap().token, "ENC:v1:cards", "left as it was");
    server.stop(true).await;
}

#[actix_web::test]
#[serial]
async fn signing_out_hands_the_token_back_and_leaves_the_vault() {
    let (url, kept, server) = with_todo_tooling().await;
    let (_first, token, _) = first_computer(&url).await;
    let second_token = signed_in(&url, "second").await;

    vault(&url, &token).sign_out().await.unwrap();

    assert!(matches!(
        vault(&url, &token).get().await,
        Err(VaultError::Refused(_))
    ));
    // Handing back a token Todo Tooling no longer knows is refused in words.
    assert!(vault(&url, &token).sign_out().await.is_err());
    let still_there = vault(&url, &second_token).get().await.unwrap();
    assert!(still_there.ciphertext.is_some() && still_there.revision == 1);
    assert_eq!(kept.lock().unwrap().tokens.len(), 1);
    server.stop(true).await;
}
