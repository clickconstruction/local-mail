// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Focus changes presentation only. No IMAP operations or Process decisions.
use super::inbox_rows::{RowBuilder, RowPage};
use super::*;
use sha2::{Digest, Sha256};

const PAGE_SIZE: usize = 5;

#[derive(Debug, Deserialize, Serialize, Clone, Copy, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Group {
    People,
    Notifications,
    Newsletters,
}

#[derive(Deserialize, Default)]
pub struct FocusRequest {
    pub account_id: String,
    #[serde(default)]
    pub pages: HashMap<Group, usize>,
    #[serde(default)]
    pub filter: String,
}

#[derive(Serialize)]
pub struct Section {
    group: Group,
    /// Mails in the section. Its pages are counted in rows, which can be fewer.
    count: usize,
    #[serde(flatten)]
    rows: RowPage,
}

/// How an earlier version named a sender in the browser's saved choices, so that
/// no plain-text sender or account was kept there. Only the import of those
/// choices still reads it.
pub(super) fn sender_key(account: &str, sender: &str) -> String {
    hex::encode(Sha256::digest(format!("{account}\0{sender}")))
}

/// The category of a mail whose sender the owner has not given one.
/// `sender` is a lower-case address.
pub fn classify(sender: &str, subject: &str, reply: bool) -> Group {
    use Group::*;
    let local = sender.split('@').next().unwrap_or_default();
    let mailbox = local.split('+').next().unwrap_or_default();
    let name = mailbox.replace(['-', '_', '.'], "");
    let subject = subject.trim_start().to_ascii_lowercase();
    let starts = |patterns: &[&str]| patterns.iter().any(|p| subject.starts_with(p));
    if reply || starts(&["re:", "fw:", "fwd:"]) {
        return People;
    }
    if matches!(
        name.as_str(),
        "news"
            | "newsletter"
            | "newsletters"
            | "digest"
            | "marketing"
            | "promotions"
            | "deals"
            | "offers"
            | "promo"
            | "bulletin"
    ) || starts(&[
        "weekly digest",
        "daily digest",
        "your weekly digest",
        "your daily digest",
        "monthly newsletter",
        "weekly newsletter",
        "newsletter:",
        "newsletter #",
    ]) {
        return Newsletters;
    }
    if matches!(
        name.as_str(),
        "noreply"
            | "donotreply"
            | "notification"
            | "notifications"
            | "notify"
            | "alert"
            | "alerts"
            | "receipts"
            | "receipt"
            | "billing"
            | "reminders"
            | "tracking"
            | "automated"
            | "updates"
            | "mailerdaemon"
            | "orders"
            | "shipping"
    ) || name.ends_with("noreply")
        || starts(&[
            "your verification code",
            "your order has shipped",
            "your receipt from ",
            "security alert:",
            "your package has been delivered",
        ])
    {
        return Notifications;
    }
    People
}

impl CacheService {
    /// Sort the entire cached Inbox into sections and rows before paging. Snoozed
    /// mail is left out until it is back, and is then as new as its return. Only
    /// decode bodies for the rows displayed, in one snapshot, even when many
    /// recent messages are bulk. The owner's sender settings win over `classify`.
    pub async fn focus_inbox(&self, request: &FocusRequest) -> Result<Vec<Section>, CacheError> {
        let store = self.sender_prefs(&request.account_id).await?;
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let mut tx = pool.begin().await?;
        let mut builders: HashMap<Group, RowBuilder> = HashMap::new();
        let filter = request.filter.trim().to_lowercase();
        Self::scan_inbox(&mut tx, &request.account_id, &filter, |mail| {
            let prefs = store.prefs(&mail.sender);
            let priority = prefs.is_some_and(|prefs| prefs.priority);
            // Priority and "with People" move the mail without changing what it is.
            let section = if priority || prefs.is_some_and(|prefs| prefs.with_people) {
                Group::People
            } else {
                prefs
                    .and_then(|prefs| prefs.category)
                    .unwrap_or_else(|| mail.automatic())
            };
            builders.entry(section).or_default().add(
                mail,
                store.group_key(&mail.sender),
                priority && mail.unread,
            );
        })
        .await?;
        let mut sections = Vec::new();
        for group in [Group::People, Group::Notifications, Group::Newsletters] {
            let builder = builders.remove(&group).unwrap_or_default();
            let count = builder.mails;
            // Unread mail from priority senders leads People.
            let rows = builder.finish(group == Group::People);
            let page = request.pages.get(&group).copied().unwrap_or(1);
            sections.push(Section {
                group,
                count,
                rows: Self::page_of_rows(&mut tx, &rows, page, PAGE_SIZE).await?,
            });
        }
        tx.commit().await?;
        Ok(sections)
    }
}

#[cfg(test)]
mod tests {
    use super::super::sender_prefs::SenderPrefChanges;
    use super::*;

    #[test]
    fn rules_are_conservative() {
        use Group::*;
        assert_eq!(
            classify("news+us@example.test", "Today", false),
            Newsletters
        );
        assert_eq!(
            classify("no-reply@example.test", "Your weekly digest", false),
            Newsletters
        );
        assert_eq!(
            classify("no_reply@example.test", "Delivery", false),
            Notifications
        );
        assert_eq!(
            classify("pat@example.test", "Can we update our newsletter?", false),
            People
        );
        assert_eq!(classify("newsome@example.test", "Hello", false), People);
        assert_eq!(classify("updates@example.test", "Re: Hello", false), People);
        assert_eq!(classify("alerts@example.test", "Changes", true), People);
        assert_eq!(classify("", "", false), People);
    }

    #[tokio::test]
    async fn group_before_paging_and_keep_the_inbox_unchanged() {
        let db = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&db).await.unwrap();
        for account in ["a", "b"] {
            sqlx::query(
                "INSERT INTO accounts(email_address,display_name,imap_host,imap_user,imap_pass)
                         VALUES(?1,?1,'example.test',?1,'')",
            )
            .bind(account)
            .execute(&db)
            .await
            .unwrap();
        }
        sqlx::query(
            "INSERT INTO folders(account_id,name) VALUES ('a','INBOX'),('b','INBOX'),('a','Sent')",
        )
        .execute(&db)
        .await
        .unwrap();
        for uid in 1..=29 {
            let folder = match uid {
                28 => 2,
                29 => 3,
                _ => 1,
            };
            let sender = match uid {
                1 => "Jo@example.test",
                2 => "notify@example.test",
                _ => "news@example.test",
            };
            sqlx::query("INSERT INTO emails(folder_id,uid,from_address,subject,flags,to_addresses,cc_addresses,internal_date)
                VALUES(?,?,?,?,'[]','[]','[]','2026-01-01 12:00:00')")
                .bind(folder).bind(uid).bind(sender).bind(format!("Note {uid}")).execute(&db).await.unwrap();
        }
        let mut cache = CacheService::new(CacheConfig::default());
        cache.db_pool = Some(db);
        let mut req = FocusRequest {
            account_id: "a".into(),
            ..Default::default()
        };
        let groups = cache.focus_inbox(&req).await.unwrap();
        let counts = |s: &[Section]| s.iter().map(|g| g.count).collect::<Vec<_>>();
        let uids = |section: &Section| {
            let emails = section.rows.emails.iter();
            emails.map(|listed| listed.email.uid).collect::<Vec<_>>()
        };
        assert_eq!(counts(&groups), [1, 1, 25]);
        assert_eq!(uids(&groups[0]), [1]);
        assert_eq!(uids(&groups[2]), [27, 26, 25, 24, 23]);
        req.pages.insert(Group::Newsletters, 999);
        let page = cache.focus_inbox(&req).await.unwrap();
        assert_eq!(page[2].rows.page, 5);
        assert_eq!(uids(&page[2])[4], 3);
        req.pages.clear();

        // The owner's category for a sender wins, in that account only.
        let set = |account: &str, senders: serde_json::Value| {
            serde_json::from_value::<SenderPrefChanges>(
                serde_json::json!({ "account_id": account, "senders": senders }),
            )
            .unwrap()
        };
        let news =
            |prefs: serde_json::Value| set("a", serde_json::json!({ "news@example.test": prefs }));
        cache
            .change_sender_prefs(&news(serde_json::json!({ "category": "people" })))
            .await
            .unwrap();
        assert_eq!(counts(&cache.focus_inbox(&req).await.unwrap()), [26, 1, 0]);
        let other = FocusRequest {
            account_id: "b".into(),
            ..Default::default()
        };
        assert_eq!(counts(&cache.focus_inbox(&other).await.unwrap()), [0, 0, 1]);

        // A grouped sender is one row before paging: its newest mails, then the next row.
        cache
            .change_sender_prefs(&news(serde_json::json!({ "grouped": true })))
            .await
            .unwrap();
        let grouped = cache.focus_inbox(&req).await.unwrap();
        assert_eq!(counts(&grouped), [1, 1, 25]);
        assert_eq!(grouped[2].rows.page_count, 1);
        assert_eq!(uids(&grouped[2]), [27, 26, 25, 24, 23]);
        assert_eq!(
            serde_json::to_value(&grouped[2].rows.groups).unwrap(),
            serde_json::json!([{ "key": "sender:news@example.test", "by": "sender",
                "label": "news@example.test", "count": 25, "unread": 25 }])
        );
        let listed = serde_json::to_value(&grouped[2].rows.emails[0]).unwrap();
        assert_eq!(listed["group_key"], "sender:news@example.test");
        assert_eq!(listed["automatic"], "newsletters");

        // "With People" lists a sender there; unread priority mail leads People.
        cache
            .change_sender_prefs(&set(
                "a",
                serde_json::json!({
                    "news@example.test": { "grouped": true, "with_people": true },
                    "notify@example.test": { "priority": true },
                }),
            ))
            .await
            .unwrap();
        let people = cache.focus_inbox(&req).await.unwrap();
        assert_eq!(counts(&people), [27, 0, 0]);
        assert_eq!(uids(&people[0]), [2, 27, 26, 25, 24, 23, 1]);
        let mark_bank_mail = |flags: &'static str| {
            sqlx::query("UPDATE emails SET flags = ? WHERE uid = 2")
                .bind(flags)
                .execute(cache.db_pool.as_ref().unwrap())
        };
        mark_bank_mail("[\"Seen\"]").await.unwrap();
        let read = cache.focus_inbox(&req).await.unwrap();
        assert_eq!(uids(&read[0]), [27, 26, 25, 24, 23, 2, 1]);
        mark_bank_mail("[]").await.unwrap();

        // Classic keeps its order and gets the same rows.
        let rows = cache.classic_inbox("a", 1, 2).await.unwrap();
        let rows = serde_json::to_value(&rows).unwrap();
        assert_eq!(rows["count"], 27);
        assert_eq!(rows["page_count"], 2);
        assert_eq!(rows["emails"].as_array().unwrap().len(), 6);
        assert_eq!(rows["emails"][5]["uid"], 2);
        assert_eq!(rows["groups"][0]["count"], 25);
        assert_eq!(rows["groups"][0]["unread"], 25);

        cache
            .change_sender_prefs(&set(
                "a",
                serde_json::json!({ "news@example.test": null, "notify@example.test": null }),
            ))
            .await
            .unwrap();
        req.filter = "JO@".into();
        assert_eq!(counts(&cache.focus_inbox(&req).await.unwrap()), [1, 0, 0]);
        let classic = cache
            .get_cached_emails_for_account("INBOX", "a", 30, 0, false)
            .await
            .unwrap();
        assert_eq!(classic.len(), 27);
        assert_eq!(classic[0].uid, 27);
        assert!(classic.iter().all(|email| email.flags.is_empty()));
    }
}
