// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Snooze: Inbox mail put away until later, and how it comes back.

use super::mail_search::{mail, OWNER};
use super::process::{cache, KAREN};
use super::*;
use chrono::Duration;
use rustymail::dashboard::services::cache::snoozed_mail::SnoozeUnseen;
use rustymail::dashboard::services::cache::snoozes::Snooze;
use rustymail::dashboard::services::snooze::{self, SnoozeError, SNOOZE_FOLDER};

const GWEN: &str = "gwen@readymix.example";
const ARCHIVE: &str = "Archive";
/// The Inbox's mails as uid, subject and age in days.
const MAILS: [(u32, &str, i64); 3] = [
    (1, "Tile choice", 3),
    (2, "Lien notice", 2),
    (3, "Schedule", 1),
];

/// An Inbox of three mails, oldest to newest: uid 1 (three days old), 2 and 3.
async fn inbox_of_three(test_name: &str) -> CacheService {
    cleanup_test_db(test_name);
    let service = setup_service_with_account(test_name, OWNER).await;
    for (uid, subject, days_old) in MAILS {
        let email = mail(uid, subject, KAREN, "Body.", days_old);
        cache(&service, SNOOZE_FOLDER, &email).await;
    }
    service
}

/// The snooze with `id`, which is expected to be there.
async fn state(service: &CacheService, id: i64) -> Snooze {
    service.snooze(id).await.unwrap().unwrap()
}

async fn unseen(service: &CacheService) -> SnoozeUnseen {
    service.snooze_unseen(OWNER).await.unwrap()
}

async fn inbox_uids(service: &CacheService) -> Vec<u32> {
    let listed = service.inbox_emails_awake(OWNER, 50, 0).await.unwrap();
    listed.iter().map(|email| email.uid).collect()
}

async fn snoozed_uids(service: &CacheService) -> Vec<u32> {
    let snoozed = snooze::snoozed(service, OWNER, Utc::now()).await.unwrap();
    snoozed.emails.iter().map(|email| email.uid).collect()
}

async fn snooze_for(service: &CacheService, uid: u32, hours: i64) -> i64 {
    let now = Utc::now();
    let wake_at = now + Duration::hours(hours);
    snooze::snooze_mail(service, OWNER, SNOOZE_FOLDER, uid, wake_at, now)
        .await
        .unwrap()
        .id
}

/// A reply to the mail with `uid`, as it arrives in the Inbox.
fn reply_to(service_uid: u32, original_message_id: &str) -> Email {
    let mut reply = mail(service_uid, "Re: Tile choice", GWEN, "Sounds good.", 0);
    reply.envelope.as_mut().unwrap().in_reply_to = Some(original_message_id.to_string());
    reply
}

#[tokio::test]
#[serial]
async fn a_snoozed_mail_leaves_the_inbox_and_taking_it_back_restores_its_place() {
    let service = inbox_of_three("snooze_and_undo").await;
    assert_eq!(inbox_uids(&service).await, [3, 2, 1]);

    let later = snooze_for(&service, 2, 48).await;
    let sooner = snooze_for(&service, 3, 2).await;

    assert_eq!(inbox_uids(&service).await, [1]);
    assert_eq!(service.count_inbox_emails_awake(OWNER).await.unwrap(), 1);
    assert_eq!(snoozed_uids(&service).await, [3, 2], "soonest back first");
    let snoozed = snooze::snoozed(&service, OWNER, Utc::now()).await.unwrap();
    assert_eq!((snoozed.count, snoozed.folder), (2, "Snoozed"));
    assert_eq!(snoozed.snoozes[0].subject.as_deref(), Some("Schedule"));
    assert!(snoozed.snoozes.iter().all(|s| s.returned_at.is_none()));

    snooze::cancel_snooze(&service, sooner).await.unwrap();
    assert_eq!(inbox_uids(&service).await, [3, 1], "back at its own place");
    assert!(service.snooze(sooner).await.unwrap().is_none());
    assert!(matches!(
        snooze::cancel_snooze(&service, sooner).await,
        Err(SnoozeError::NotFound(_))
    ));
    assert_eq!(snoozed_uids(&service).await, [2]);
    assert!(service.snooze(later).await.unwrap().is_some());
    cleanup_test_db("snooze_and_undo");
}

#[tokio::test]
#[serial]
async fn a_mail_whose_time_has_come_is_at_the_top_of_the_inbox_until_it_is_opened() {
    let service = inbox_of_three("snooze_wakes").await;
    let id = snooze_for(&service, 1, 1).await;
    let other = snooze_for(&service, 2, 5).await;

    let due = Utc::now() + Duration::hours(1) + Duration::seconds(5);
    service.settle_snoozes(due).await.unwrap();

    assert_eq!(inbox_uids(&service).await, [1, 3], "oldest mail first");
    let back = state(&service, id).await;
    assert_eq!(back.returned_because.as_deref(), Some("time"));
    assert_eq!(back.returned_at, Some(due));
    assert!(!back.missed, "the app was open when its time came");
    assert!(back.seen_at.is_none());
    assert!(state(&service, other).await.returned_at.is_none());

    service.mark_snooze_seen(id).await.unwrap();
    assert!(state(&service, id).await.seen_at.is_some());
    assert_eq!(inbox_uids(&service).await, [1, 3], "it keeps its new place");

    // The other one's time passes while nothing is asking.
    let much_later = due + Duration::days(2);
    service.settle_snoozes(much_later).await.unwrap();
    assert!(state(&service, other).await.missed);
    cleanup_test_db("snooze_wakes");
}

#[tokio::test]
#[serial]
async fn a_reply_ends_the_snooze_and_the_mail_sits_under_it() {
    let service = inbox_of_three("snooze_reply").await;
    let asleep = snooze_for(&service, 1, 72).await;
    let untouched = snooze_for(&service, 2, 72).await;
    let original = state(&service, asleep).await.message_id;

    cache(&service, SNOOZE_FOLDER, &reply_to(4, &original)).await;
    service.settle_snoozes(Utc::now()).await.unwrap();

    assert_eq!(inbox_uids(&service).await, [4, 1, 3]);
    let back = state(&service, asleep).await;
    assert_eq!(back.returned_because.as_deref(), Some("reply"));
    assert!(state(&service, untouched).await.returned_at.is_none());
    cleanup_test_db("snooze_reply");
}

#[tokio::test]
#[serial]
async fn a_reply_that_was_there_before_the_snooze_does_not_end_it() {
    let service = inbox_of_three("snooze_old_reply").await;
    let original = mail(1, "Tile choice", KAREN, "Body.", 3)
        .envelope
        .unwrap()
        .message_id
        .unwrap();
    cache(&service, SNOOZE_FOLDER, &reply_to(4, &original)).await;

    let asleep = snooze_for(&service, 1, 72).await;
    service.settle_snoozes(Utc::now()).await.unwrap();

    assert!(state(&service, asleep).await.returned_at.is_none());
    cleanup_test_db("snooze_old_reply");
}

#[tokio::test]
#[serial]
async fn only_inbox_mail_is_snoozed_and_only_until_a_time_still_to_come() {
    let service = inbox_of_three("snooze_rules").await;
    cache(&service, ARCHIVE, &mail(9, "Old", KAREN, "Body.", 40)).await;
    let now = Utc::now();
    let later = now + Duration::hours(3);

    let elsewhere = snooze::snooze_mail(&service, OWNER, ARCHIVE, 9, later, now).await;
    assert!(matches!(elsewhere, Err(SnoozeError::Invalid(_))));
    let past = snooze::snooze_mail(&service, OWNER, SNOOZE_FOLDER, 1, now, now).await;
    assert!(matches!(past, Err(SnoozeError::Invalid(_))));
    let missing = snooze::snooze_mail(&service, OWNER, SNOOZE_FOLDER, 77, later, now).await;
    assert!(matches!(missing, Err(SnoozeError::NotFound(_))));
    assert_eq!(inbox_uids(&service).await, [3, 2, 1], "nothing was snoozed");

    let id = snooze_for(&service, 1, 3).await;
    let moved = snooze::change_snooze(&service, id, now + Duration::days(4), now)
        .await
        .unwrap();
    assert_eq!(moved.wake_at, now + Duration::days(4));
    let back_then = snooze::change_snooze(&service, id, now - Duration::hours(1), now);
    assert!(matches!(back_then.await, Err(SnoozeError::Invalid(_))));

    let woken = snooze::wake_now(&service, id, now).await.unwrap();
    assert_eq!(woken.returned_because.as_deref(), Some("asked"));
    assert_eq!(inbox_uids(&service).await, [1, 3, 2]);
    let again = snooze::change_snooze(&service, id, later, now).await;
    assert!(matches!(again, Err(SnoozeError::NotFound(_))), "it is back");

    // Snoozing it again starts over.
    let second = snooze_for(&service, 1, 3).await;
    assert_eq!(second, id);
    assert_eq!(inbox_uids(&service).await, [3, 2]);
    cleanup_test_db("snooze_rules");
}

#[tokio::test]
#[serial]
async fn the_unread_count_and_the_process_queue_leave_out_what_is_asleep() {
    let service = inbox_of_three("snooze_counts").await;
    let mut unread = mail(5, "Invoice 114", GWEN, "Attached.", 0);
    unread.flags = vec![];
    cache(&service, SNOOZE_FOLDER, &unread).await;
    // The read flag as synced mail carries it in the cache.
    let mut read_mail = mail(1, "Tile choice", KAREN, "Body.", 3);
    read_mail.flags = vec!["Seen".to_string()];
    cache(&service, SNOOZE_FOLDER, &read_mail).await;
    assert_eq!(unseen(&service).await, SnoozeUnseen::default());

    snooze_for(&service, 5, 4).await;
    let read = snooze_for(&service, 1, 4).await;
    let counted = unseen(&service).await;
    assert_eq!((counted.asleep_unread, counted.back_read), (1, 0));
    assert_eq!(counted.apply(6), 5);
    let queued = service.mail_to_process(OWNER, SNOOZE_FOLDER, 50).await;
    assert_eq!(queued.unwrap().len(), 2, "the mails that are not asleep");

    snooze::wake_now(&service, read, Utc::now()).await.unwrap();
    let counted = unseen(&service).await;
    assert_eq!((counted.asleep_unread, counted.back_read), (1, 1));
    assert_eq!(counted.apply(6), 6, "back mail counts until it is opened");
    service.mark_snooze_seen(read).await.unwrap();
    assert_eq!(unseen(&service).await.back_read, 0);
    assert_eq!(counted.apply(0), 0, "never below nothing");
    cleanup_test_db("snooze_counts");
}

#[tokio::test]
#[serial]
async fn a_snooze_whose_mail_left_the_inbox_is_dropped_when_its_time_comes() {
    let service = inbox_of_three("snooze_mail_gone").await;
    let id = snooze_for(&service, 2, 1).await;
    let pool = service.db_pool.as_ref().unwrap();
    sqlx::query("DELETE FROM emails WHERE uid = 2")
        .execute(pool)
        .await
        .unwrap();

    assert!(snoozed_uids(&service).await.is_empty(), "nothing to list");
    let listed = service.snoozes_for_account(OWNER).await.unwrap();
    assert!(listed.is_empty());
    let later = Utc::now() + Duration::hours(2);
    service.settle_snoozes(later).await.unwrap();
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM snoozes WHERE id = ?")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
    cleanup_test_db("snooze_mail_gone");
}

/// The Inbox's rows as (count, group counts, uids), read the way the dashboard gets them.
async fn classic_rows(service: &CacheService) -> (u64, Vec<u64>, Vec<u64>) {
    let inbox = service.classic_inbox(OWNER, 1, 50).await.unwrap();
    let inbox = serde_json::to_value(inbox).unwrap();
    let numbers = |list: &serde_json::Value, key: &str| -> Vec<u64> {
        let items = list.as_array().unwrap().iter();
        items.map(|item| item[key].as_u64().unwrap()).collect()
    };
    (
        inbox["count"].as_u64().unwrap(),
        numbers(&inbox["groups"], "count"),
        numbers(&inbox["emails"], "uid"),
    )
}

#[tokio::test]
#[serial]
async fn the_inbox_rows_and_a_grouped_sender_leave_out_snoozed_mail_until_it_is_back() {
    use rustymail::dashboard::services::cache::focus::FocusRequest;
    let service = inbox_of_three("snooze_in_rows").await;
    let grouped =
        serde_json::json!({ "account_id": OWNER, "senders": { KAREN: { "grouped": true } } });
    service
        .change_sender_prefs(&serde_json::from_value(grouped).unwrap())
        .await
        .unwrap();
    assert_eq!(classic_rows(&service).await, (3, vec![3], vec![3, 2, 1]));

    let id = snooze_for(&service, 3, 2).await;
    assert_eq!(classic_rows(&service).await, (2, vec![2], vec![2, 1]));
    let focus: FocusRequest =
        serde_json::from_value(serde_json::json!({ "account_id": OWNER })).unwrap();
    let sections = serde_json::to_value(service.focus_inbox(&focus).await.unwrap()).unwrap();
    assert_eq!(
        sections[0]["count"], 2,
        "People leaves the snoozed mail out too"
    );

    snooze::wake_now(&service, id, Utc::now()).await.unwrap();
    assert_eq!(classic_rows(&service).await, (3, vec![3], vec![3, 2, 1]));
    cleanup_test_db("snooze_in_rows");
}
