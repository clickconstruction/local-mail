// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! New Inbox mail for the Mac app to announce, and the one rule that decides
//! which mail that is. Read-only: no IMAP, no message bodies, no flag changes.

use super::focus::{classify, Group};
use super::sender_prefs::{SenderPrefStore, SenderPrefs};
use super::*;

/// Names how long after it arrived a mail still counts as new, in seconds.
pub const NEW_MAIL_WINDOW_ENV: &str = "NEW_MAIL_NOTIFY_WINDOW_SECONDS";
/// A day: a Mac that was asleep or paused overnight still announces that night's
/// mail, and one that was away for weeks does not announce all of it.
const DEFAULT_NEW_MAIL_WINDOW_SECONDS: i64 = 86_400;
/// How the cached flags, a JSON list, name a mail that was read.
const SEEN_FLAG_PATTERN: &str = "%\"Seen\"%";

/// The window from the environment, or a day when it is unset or not a positive number.
pub fn new_mail_window_seconds() -> i64 {
    std::env::var(NEW_MAIL_WINDOW_ENV)
        .ok()
        .and_then(|value| value.trim().parse().ok())
        .filter(|seconds| *seconds > 0)
        .unwrap_or(DEFAULT_NEW_MAIL_WINDOW_SECONDS)
}

impl SenderPrefs {
    /// Whether new mail from this sender is announced. The owner's choice wins.
    /// Left alone, people and priority senders notify and the rest stay quiet.
    /// "Show with People" moves mail in Focus without making its sender a person.
    /// `automatic` is what `classify` made of the mail.
    pub fn notifies(&self, automatic: Group) -> bool {
        self.notify
            .unwrap_or(self.priority || self.category.unwrap_or(automatic) == Group::People)
    }
}

/// What a notification may show, and where the mail is. Never the body.
#[derive(Debug, Serialize, PartialEq)]
pub struct MailToAnnounce {
    account: String,
    folder: String,
    uid: i64,
    /// The sender's name, or the address when the mail gives no name.
    sender: String,
    subject: String,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct NewMail {
    /// The newest mail in the cache. Asking again with this as `after` answers
    /// only mail downloaded since.
    latest: i64,
    mails: Vec<MailToAnnounce>,
}

impl CacheService {
    /// Mail downloaded after the mail numbered `after` that should be announced:
    /// in the Inbox of an active account, unread, arrived within `window` seconds
    /// of `now` and after its account was added here, and from a sender who
    /// notifies. Without `after` nothing is announced; the answer only says
    /// where to start.
    pub async fn new_mail_to_announce(
        &self,
        after: Option<i64>,
        now: i64,
        window: i64,
    ) -> Result<NewMail, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let latest: i64 = sqlx::query_scalar("SELECT COALESCE(MAX(id), 0) FROM emails")
            .fetch_one(pool)
            .await?;
        let mut mails = Vec::new();
        let Some(after) = after else {
            return Ok(NewMail { latest, mails });
        };
        // Mail saved while this runs is left for the next call: nothing above `latest`.
        let rows = sqlx::query(
            "SELECT e.uid, f.account_id, f.name AS folder, e.from_address, e.from_name,
                    e.subject, e.in_reply_to
             FROM emails e
             JOIN folders f ON f.id = e.folder_id
             JOIN accounts a ON a.email_address = f.account_id
             WHERE e.id > ?1 AND e.id <= ?2
               AND a.is_active = 1 AND f.name = 'INBOX' COLLATE NOCASE
               AND unixepoch(e.internal_date) > ?3 - ?4
               AND unixepoch(e.internal_date) >= COALESCE(unixepoch(a.created_at), 0)
               AND COALESCE(e.flags, '') NOT LIKE ?5
             ORDER BY e.id",
        )
        .bind(after)
        .bind(latest)
        .bind(now)
        .bind(window)
        .bind(SEEN_FLAG_PATTERN)
        .fetch_all(pool)
        .await?;
        let mut stores: HashMap<String, SenderPrefStore> = HashMap::new();
        for row in rows {
            let account: String = row.get("account_id");
            if !stores.contains_key(&account) {
                stores.insert(account.clone(), self.sender_prefs(&account).await?);
            }
            let field = |name: &str| row.get::<Option<&str>, _>(name).unwrap_or_default().trim();
            let address = field("from_address").to_lowercase();
            let subject = field("subject");
            let automatic = classify(&address, subject, !field("in_reply_to").is_empty());
            let notifies = match stores[&account].prefs(&address) {
                Some(prefs) => prefs.notifies(automatic),
                None => SenderPrefs::default().notifies(automatic),
            };
            if !notifies {
                continue;
            }
            mails.push(MailToAnnounce {
                folder: row.get("folder"),
                uid: row.get("uid"),
                sender: match field("from_name") {
                    "" => address,
                    name => name.to_string(),
                },
                subject: subject.to_string(),
                account,
            });
        }
        Ok(NewMail { latest, mails })
    }
}

#[cfg(test)]
mod tests {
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
        mails.map(|mail| (mail.account.as_str(), mail.uid)).collect()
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
}
