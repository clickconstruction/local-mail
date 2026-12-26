// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Sender controls: what the owner decided about a sender's mail in the Inbox.
//! Kept per account. Only how the Inbox is shown changes; no mail moves.

use super::focus::{sender_key, Group};
use super::*;
use std::collections::BTreeMap;
use std::ops::Not;

/// One sender's settings. Every field left out means automatic.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct SenderPrefs {
    /// Which Focus section their mail belongs to.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub category: Option<Group>,
    /// One row for all of this sender's mail.
    #[serde(default, skip_serializing_if = "Not::not")]
    pub grouped: bool,
    /// Marked in every list, and on top of People in Focus while unread.
    #[serde(default, skip_serializing_if = "Not::not")]
    pub priority: bool,
    /// Listed with People in Focus without becoming a person.
    #[serde(default, skip_serializing_if = "Not::not")]
    pub with_people: bool,
    /// Left out: people and priority senders notify, the rest stay quiet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notify: Option<bool>,
}

impl SenderPrefs {
    fn is_automatic(&self) -> bool {
        *self == Self::default()
    }
}

/// An account's sender settings, as the dashboard reads them.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct SenderPrefStore {
    /// By lower-case address.
    pub senders: BTreeMap<String, SenderPrefs>,
    /// Domains whose mail is one row. A domain also covers its subdomains.
    pub grouped_domains: Vec<String>,
}

/// Changes to make together. A sender given as null, or with nothing set, goes
/// back to automatic. A domain is grouped (true) or not (false).
#[derive(Debug, Default, Deserialize)]
pub struct SenderPrefChanges {
    pub account_id: String,
    #[serde(default)]
    pub senders: BTreeMap<String, Option<SenderPrefs>>,
    #[serde(default)]
    pub grouped_domains: BTreeMap<String, bool>,
}

/// The part of an address after its last `@`.
fn domain_of(address: &str) -> &str {
    address.rsplit_once('@').map_or("", |(_, domain)| domain)
}

/// Triage's sender rules read a domain the same way: it also matches its subdomains.
fn domain_covers(domain: &str, host: &str) -> bool {
    host == domain
        || host
            .strip_suffix(domain)
            .is_some_and(|rest| rest.ends_with('.'))
}

impl SenderPrefStore {
    pub fn prefs(&self, sender: &str) -> Option<&SenderPrefs> {
        self.senders.get(sender)
    }

    /// The row a sender's mail collapses into, if any: `domain:<domain>` or
    /// `sender:<address>`. A grouped domain wins over the sender's own choice.
    /// `sender` is a lower-case address.
    pub fn group_key(&self, sender: &str) -> Option<String> {
        let host = domain_of(sender);
        if host.is_empty() {
            return None;
        }
        if let Some(domain) = self
            .grouped_domains
            .iter()
            .find(|domain| domain_covers(domain, host))
        {
            return Some(format!("domain:{domain}"));
        }
        self.prefs(sender)
            .is_some_and(|prefs| prefs.grouped)
            .then(|| format!("sender:{sender}"))
    }
}

fn normal(text: &str) -> String {
    text.trim().to_lowercase()
}

impl CacheService {
    pub async fn sender_prefs(&self, account_id: &str) -> Result<SenderPrefStore, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let mut store = SenderPrefStore::default();
        let rows = sqlx::query(
            "SELECT sender_address, category, grouped, priority, with_people, notify
             FROM sender_preferences WHERE account_id = ?",
        )
        .bind(account_id)
        .fetch_all(pool)
        .await?;
        for row in rows {
            let category: Option<String> = row.get("category");
            let prefs = SenderPrefs {
                // A category this version does not know is read as automatic.
                category: category
                    .and_then(|name| serde_json::from_value(serde_json::Value::String(name)).ok()),
                grouped: row.get("grouped"),
                priority: row.get("priority"),
                with_people: row.get("with_people"),
                notify: row.get("notify"),
            };
            store.senders.insert(row.get("sender_address"), prefs);
        }
        store.grouped_domains = sqlx::query_scalar(
            "SELECT domain FROM grouped_sender_domains WHERE account_id = ? ORDER BY domain",
        )
        .bind(account_id)
        .fetch_all(pool)
        .await?;
        Ok(store)
    }

    /// Makes every change or none, and answers the settings as they now are.
    pub async fn change_sender_prefs(
        &self,
        changes: &SenderPrefChanges,
    ) -> Result<SenderPrefStore, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let account = &changes.account_id;
        let now = Utc::now();
        let mut tx = pool.begin().await?;
        for (address, prefs) in &changes.senders {
            let address = normal(address);
            if domain_of(&address).is_empty() {
                return Err(CacheError::OperationFailed(format!(
                    "Not an email address: {address}"
                )));
            }
            match prefs.as_ref().filter(|prefs| !prefs.is_automatic()) {
                Some(prefs) => {
                    let category = match prefs.category {
                        Some(group) => serde_json::to_value(group)?.as_str().map(str::to_string),
                        None => None,
                    };
                    sqlx::query(
                        "INSERT INTO sender_preferences
                            (account_id, sender_address, category, grouped, priority, with_people, notify, updated_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                         ON CONFLICT(account_id, sender_address) DO UPDATE SET
                            category = excluded.category, grouped = excluded.grouped,
                            priority = excluded.priority, with_people = excluded.with_people,
                            notify = excluded.notify, updated_at = excluded.updated_at",
                    )
                    .bind(account)
                    .bind(&address)
                    .bind(category)
                    .bind(prefs.grouped)
                    .bind(prefs.priority)
                    .bind(prefs.with_people)
                    .bind(prefs.notify)
                    .bind(now)
                    .execute(&mut *tx)
                    .await?;
                }
                None => {
                    sqlx::query(
                        "DELETE FROM sender_preferences WHERE account_id = ? AND sender_address = ?",
                    )
                    .bind(account)
                    .bind(&address)
                    .execute(&mut *tx)
                    .await?;
                }
            }
        }
        for (domain, grouped) in &changes.grouped_domains {
            let domain = normal(domain);
            if domain.is_empty() || domain.contains('@') {
                return Err(CacheError::OperationFailed(format!(
                    "Not a domain: {domain}"
                )));
            }
            let change = if *grouped {
                sqlx::query(
                    "INSERT OR IGNORE INTO grouped_sender_domains (account_id, domain, updated_at) VALUES (?, ?, ?)",
                )
                .bind(account)
                .bind(&domain)
                .bind(now)
            } else {
                sqlx::query(
                    "DELETE FROM grouped_sender_domains WHERE account_id = ? AND domain = ?",
                )
                .bind(account)
                .bind(&domain)
            };
            change.execute(&mut *tx).await?;
        }
        tx.commit().await?;
        self.sender_prefs(account).await
    }

    /// Takes over the categories an earlier version kept in the browser, where each
    /// sender was a hash of account and address. A hash is matched against the
    /// senders of the account's cached mail. A category already set here is kept.
    /// Answers the hashes it could match, for the browser to forget.
    pub async fn import_sender_rules(
        &self,
        account_id: &str,
        rules: &HashMap<String, Group>,
    ) -> Result<Vec<String>, CacheError> {
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let mut matched = Vec::new();
        if rules.is_empty() {
            return Ok(matched);
        }
        let senders: Vec<String> = sqlx::query_scalar(
            "SELECT DISTINCT LOWER(TRIM(e.from_address)) FROM emails e
             JOIN folders f ON f.id = e.folder_id
             WHERE f.account_id = ? AND e.from_address IS NOT NULL AND TRIM(e.from_address) <> ''",
        )
        .bind(account_id)
        .fetch_all(pool)
        .await?;
        let now = Utc::now();
        let mut tx = pool.begin().await?;
        for sender in senders {
            let key = sender_key(account_id, &sender);
            let Some(group) = rules.get(&key) else {
                continue;
            };
            sqlx::query(
                "INSERT INTO sender_preferences (account_id, sender_address, category, updated_at)
                 VALUES (?, ?, ?, ?)
                 ON CONFLICT(account_id, sender_address) DO UPDATE SET
                    category = COALESCE(sender_preferences.category, excluded.category)",
            )
            .bind(account_id)
            .bind(&sender)
            .bind(serde_json::to_value(group)?.as_str().map(str::to_string))
            .bind(now)
            .execute(&mut *tx)
            .await?;
            matched.push(key);
        }
        tx.commit().await?;
        Ok(matched)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn cache() -> CacheService {
        let db = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&db).await.unwrap();
        let mut cache = CacheService::new(CacheConfig::default());
        cache.db_pool = Some(db);
        cache
    }

    fn changes(json: serde_json::Value) -> SenderPrefChanges {
        serde_json::from_value(json).unwrap()
    }

    #[test]
    fn a_grouped_domain_covers_its_subdomains_and_wins_over_the_sender() {
        let mut store = SenderPrefStore::default();
        store.senders.insert(
            "orders@shop.example.test".into(),
            SenderPrefs {
                grouped: true,
                ..Default::default()
            },
        );
        assert_eq!(
            store.group_key("orders@shop.example.test").as_deref(),
            Some("sender:orders@shop.example.test")
        );
        assert_eq!(store.group_key("tracking@shop.example.test"), None);
        store.grouped_domains.push("example.test".into());
        assert_eq!(
            store.group_key("orders@shop.example.test").as_deref(),
            Some("domain:example.test")
        );
        assert_eq!(
            store.group_key("jo@example.test").as_deref(),
            Some("domain:example.test")
        );
        assert_eq!(store.group_key("jo@notexample.test"), None);
        assert_eq!(store.group_key("no address"), None);
    }

    #[tokio::test]
    async fn changes_are_kept_per_account_and_undone_by_setting_nothing() {
        let cache = cache().await;
        let store = cache
            .change_sender_prefs(&changes(serde_json::json!({
                "account_id": "a",
                "senders": {
                    " News@Example.test ": { "category": "people", "priority": true },
                    "quiet@example.test": { "notify": false },
                },
                "grouped_domains": { "Shop.Example.test": true },
            })))
            .await
            .unwrap();
        assert_eq!(
            serde_json::to_value(&store).unwrap(),
            serde_json::json!({
                "senders": {
                    "news@example.test": { "category": "people", "priority": true },
                    "quiet@example.test": { "notify": false },
                },
                "grouped_domains": ["shop.example.test"],
            })
        );
        assert_eq!(
            cache.sender_prefs("b").await.unwrap(),
            SenderPrefStore::default()
        );
        let store = cache
            .change_sender_prefs(&changes(serde_json::json!({
                "account_id": "a",
                "senders": { "news@example.test": null, "quiet@example.test": {} },
                "grouped_domains": { "shop.example.test": false },
            })))
            .await
            .unwrap();
        assert_eq!(store, SenderPrefStore::default());
    }

    #[tokio::test]
    async fn a_bad_address_changes_nothing() {
        let cache = cache().await;
        let result = cache
            .change_sender_prefs(&changes(serde_json::json!({
                "account_id": "a",
                "senders": { "jo@example.test": { "priority": true }, "not an address": { "priority": true } },
            })))
            .await;
        assert!(result.is_err());
        assert_eq!(
            cache.sender_prefs("a").await.unwrap(),
            SenderPrefStore::default()
        );
    }

    #[tokio::test]
    async fn browser_rules_are_matched_to_senders_without_replacing_a_choice() {
        let cache = cache().await;
        let db = cache.db_pool.as_ref().unwrap();
        sqlx::query(
            "INSERT INTO accounts(email_address,display_name,imap_host,imap_user,imap_pass)
             VALUES('a','a','example.test','a','')",
        )
        .execute(db)
        .await
        .unwrap();
        sqlx::query("INSERT INTO folders(account_id,name) VALUES ('a','INBOX')")
            .execute(db)
            .await
            .unwrap();
        for (uid, sender) in [(1, "News@example.test"), (2, "jo@example.test")] {
            sqlx::query(
                "INSERT INTO emails(folder_id,uid,from_address,subject,flags,to_addresses,cc_addresses,internal_date)
                 VALUES(1,?,?,'Note','[]','[]','[]','2026-01-01 12:00:00')",
            )
            .bind(uid)
            .bind(sender)
            .execute(db)
            .await
            .unwrap();
        }
        cache
            .change_sender_prefs(&changes(serde_json::json!({
                "account_id": "a",
                "senders": { "jo@example.test": { "category": "newsletters" } },
            })))
            .await
            .unwrap();
        let news = sender_key("a", "news@example.test");
        let rules = HashMap::from([
            (news.clone(), Group::People),
            (sender_key("a", "jo@example.test"), Group::Notifications),
            (sender_key("a", "gone@example.test"), Group::People),
        ]);
        let mut matched = cache.import_sender_rules("a", &rules).await.unwrap();
        matched.sort();
        let mut expected = vec![news, sender_key("a", "jo@example.test")];
        expected.sort();
        assert_eq!(matched, expected);
        let store = cache.sender_prefs("a").await.unwrap();
        assert_eq!(
            store.prefs("news@example.test").unwrap().category,
            Some(Group::People)
        );
        assert_eq!(
            store.prefs("jo@example.test").unwrap().category,
            Some(Group::Newsletters)
        );
    }
}
