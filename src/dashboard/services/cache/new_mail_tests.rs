// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Tests of the rule for announcing new mail, and of the answer built on it.

use super::super::sender_prefs::SenderPrefChanges;
use super::*;

const NOW: i64 = 1_800_000_000;
const DAY: i64 = 86_400;

fn prefs(json: serde_json::Value) -> SenderPrefs {
    serde_json::from_value(json).unwrap()
}

#[test]
fn people_and_priority_senders_notify_unless_the_owner_says_otherwise() {
    use Group::*;
    let automatic = SenderPrefs::default();
    assert!(automatic.notifies(People));
    assert!(!automatic.notifies(Notifications));
    assert!(!automatic.notifies(Newsletters));

    // The owner's category counts as what the sender is.
    assert!(prefs(serde_json::json!({ "category": "people" })).notifies(Newsletters));
    assert!(!prefs(serde_json::json!({ "category": "newsletters" })).notifies(People));
    assert!(prefs(serde_json::json!({ "priority": true })).notifies(Notifications));
    // Listed with People, but still a newsletter.
    assert!(!prefs(serde_json::json!({ "with_people": true })).notifies(Newsletters));
    assert!(!prefs(serde_json::json!({ "grouped": true })).notifies(Notifications));

    // "Notify me" set either way wins over everything else.
    assert!(prefs(serde_json::json!({ "notify": true })).notifies(Newsletters));
    assert!(!prefs(serde_json::json!({ "notify": false })).notifies(People));
    assert!(!prefs(serde_json::json!({ "notify": false, "priority": true })).notifies(People));
    assert!(
        prefs(serde_json::json!({ "notify": true, "category": "notifications" }))
            .notifies(Notifications)
    );
}

#[test]
fn the_window_is_a_day_unless_the_environment_names_a_positive_number() {
    // One test reads and writes this variable, so no other can see it half set.
    std::env::remove_var(NEW_MAIL_WINDOW_ENV);
    assert_eq!(new_mail_window_seconds(), DAY);
    std::env::set_var(NEW_MAIL_WINDOW_ENV, " 3600 ");
    assert_eq!(new_mail_window_seconds(), 3600);
    for unusable in ["0", "-5", "soon", ""] {
        std::env::set_var(NEW_MAIL_WINDOW_ENV, unusable);
        assert_eq!(new_mail_window_seconds(), DAY);
    }
    std::env::remove_var(NEW_MAIL_WINDOW_ENV);
}

struct Mail {
    folder: i64,
    uid: i64,
    from: &'static str,
    name: Option<&'static str>,
    subject: &'static str,
    age: i64,
    flags: &'static str,
}

fn mail(folder: i64, uid: i64, from: &'static str, subject: &'static str) -> Mail {
    Mail {
        folder,
        uid,
        from,
        name: None,
        subject,
        age: 60,
        flags: "[]",
    }
}

async fn save(cache: &CacheService, mail: Mail) {
    sqlx::query(
        "INSERT INTO emails(folder_id,uid,from_address,from_name,subject,flags,to_addresses,cc_addresses,internal_date)
         VALUES(?,?,?,?,?,?,'[]','[]',datetime(?,'unixepoch'))",
    )
    .bind(mail.folder)
    .bind(mail.uid)
    .bind(mail.from)
    .bind(mail.name)
    .bind(mail.subject)
    .bind(mail.flags)
    .bind(NOW - mail.age)
    .execute(cache.db_pool.as_ref().unwrap())
    .await
    .unwrap();
}

/// Accounts a, b (added a week ago) and off (not active); folders 1 a/INBOX,
/// 2 a/Archive, 3 b/Inbox, 4 off/INBOX.
async fn cache() -> CacheService {
    let db = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .unwrap();
    sqlx::migrate!("./migrations").run(&db).await.unwrap();
    for account in ["a", "b", "off"] {
        sqlx::query(
            "INSERT INTO accounts(email_address,display_name,imap_host,imap_user,imap_pass,is_active,created_at)
             VALUES(?1,?1,'example.test',?1,'',?1!='off',datetime(?2,'unixepoch'))",
        )
        .bind(account)
        .bind(NOW - 7 * DAY)
        .execute(&db)
        .await
        .unwrap();
    }
    sqlx::query(
        "INSERT INTO folders(account_id,name) VALUES ('a','INBOX'),('a','Archive'),('b','Inbox'),('off','INBOX')",
    )
    .execute(&db)
    .await
    .unwrap();
    let mut cache = CacheService::new(CacheConfig::default());
    cache.db_pool = Some(db);
    cache
}

fn announced(new: &NewMail) -> Vec<(&str, i64)> {
    let mails = new.mails.iter();
    mails
        .map(|mail| (mail.account.as_str(), mail.uid))
        .collect()
}

#[tokio::test]
async fn only_new_unread_inbox_mail_from_senders_who_notify_is_announced() {
    let cache = cache().await;
    save(&cache, mail(1, 1, "old@example.test", "Already here")).await;

    // The first question announces nothing, however new the mail is.
    let start = cache.new_mail_to_announce(None, NOW, DAY).await.unwrap();
    assert_eq!((start.latest, start.mails.len()), (1, 0));

    let jo = Mail {
        name: Some(" Jo Park "),
        ..mail(1, 2, "Jo@Example.test", "Lunch on Friday?")
    };
    save(&cache, jo).await;
    save(&cache, mail(1, 3, "news@example.test", "This week")).await;
    save(&cache, mail(1, 4, "no-reply@example.test", "Your receipt")).await;
    save(&cache, mail(1, 5, "alerts@example.test", "Re: Outage")).await;
    // Not the Inbox, not an active account.
    save(&cache, mail(2, 6, "pat@example.test", "Filed")).await;
    save(&cache, mail(4, 7, "pat@example.test", "Hello")).await;
    // Another account's Inbox, whatever the case of its name.
    save(&cache, mail(3, 8, "pat@example.test", "Hello")).await;
    // Read elsewhere before it was downloaded.
    let read = Mail {
        flags: "[\"Seen\"]",
        ..mail(1, 9, "sam@example.test", "Seen on the phone")
    };
    save(&cache, read).await;
    // Arrived before the window, and before the account was added here.
    let stale = Mail {
        age: DAY + 1,
        ..mail(1, 10, "sam@example.test", "Last week")
    };
    save(&cache, stale).await;
    let before_setup = Mail {
        age: 8 * DAY,
        ..mail(1, 11, "sam@example.test", "Before this Mac")
    };
    save(&cache, before_setup).await;

    let new = cache
        .new_mail_to_announce(Some(start.latest), NOW, DAY)
        .await
        .unwrap();
    assert_eq!(new.latest, 11);
    assert_eq!(announced(&new), [("a", 2), ("a", 5), ("b", 8)]);
    assert_eq!(
        serde_json::to_value(&new.mails[0]).unwrap(),
        serde_json::json!({ "account": "a", "folder": "INBOX", "uid": 2,
            "sender": "Jo Park", "subject": "Lunch on Friday?" })
    );
    assert_eq!(new.mails[1].sender, "alerts@example.test");
    assert_eq!(new.mails[2].folder, "Inbox");
    // A window of a month still leaves out mail from before the account was added.
    let month = cache
        .new_mail_to_announce(Some(start.latest), NOW, 30 * DAY)
        .await
        .unwrap();
    assert_eq!(announced(&month), [("a", 2), ("a", 5), ("b", 8), ("a", 10)]);
    // Mail the owner snoozed is not in the Inbox until it is back, so a copy
    // downloaded again in the meantime is not announced either.
    let db = cache.db_pool.as_ref().unwrap();
    sqlx::query("UPDATE emails SET message_id = '<lunch@example.test>' WHERE uid = 2")
        .execute(db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO snoozes(account_id,message_id,wake_at,created_at)
         VALUES('a','<lunch@example.test>',datetime(?1 + 3600,'unixepoch'),datetime(?1,'unixepoch'))",
    )
    .bind(NOW)
    .execute(db)
    .await
    .unwrap();
    let asleep = cache
        .new_mail_to_announce(Some(start.latest), NOW, DAY)
        .await
        .unwrap();
    assert_eq!(announced(&asleep), [("a", 5), ("b", 8)]);
    sqlx::query("UPDATE snoozes SET returned_at = datetime(?,'unixepoch')")
        .bind(NOW)
        .execute(db)
        .await
        .unwrap();
    let back = cache
        .new_mail_to_announce(Some(start.latest), NOW, DAY)
        .await
        .unwrap();
    assert_eq!(announced(&back), [("a", 2), ("a", 5), ("b", 8)]);
    // Asked again from where the answer ended, nothing is announced twice.
    let again = cache
        .new_mail_to_announce(Some(new.latest), NOW, DAY)
        .await
        .unwrap();
    assert_eq!((again.latest, again.mails.len()), (11, 0));
}

#[tokio::test]
async fn the_owners_sender_settings_decide_per_account() {
    let cache = cache().await;
    let changes: SenderPrefChanges = serde_json::from_value(serde_json::json!({
        "account_id": "a",
        "senders": {
            "news@example.test": { "notify": true },
            "jo@example.test": { "notify": false },
            "bank-alerts@example.test": { "priority": true },
            "digest@example.test": { "with_people": true },
            "shop@example.test": { "category": "newsletters" },
        },
    }))
    .unwrap();
    cache.change_sender_prefs(&changes).await.unwrap();
    for (uid, sender) in [
        (1, "news@example.test"),
        (2, "jo@example.test"),
        (3, "bank-alerts@example.test"),
        (4, "digest@example.test"),
        (5, "shop@example.test"),
    ] {
        save(&cache, mail(1, uid, sender, "Note")).await;
        // The same senders in an account with no settings of its own.
        save(&cache, mail(3, uid, sender, "Note")).await;
    }
    let new = cache.new_mail_to_announce(Some(0), NOW, DAY).await.unwrap();
    assert_eq!(
        announced(&new),
        [("a", 1), ("b", 2), ("a", 3), ("b", 3), ("b", 5)]
    );
}
