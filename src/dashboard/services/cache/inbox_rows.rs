// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The rows of the Inbox: one per mail, and one for all the mail of a sender or
//! domain the owner grouped. The whole cached Inbox becomes rows before it is cut
//! into pages, so a page holds whole groups and the page count is of rows.
//! Presentation only. No IMAP operations.

use super::focus::{classify, Group};
use super::*;
use futures_util::TryStreamExt;
use sqlx::{Sqlite, Transaction};

/// How many of a grouped sender's mails are listed under its row. The rest are in Search.
const GROUP_OPEN_ROWS: usize = 5;
/// How the cached flags, a JSON list, name a mail that was read.
const SEEN_FLAG: &str = "\"Seen\"";
const DOMAIN_KEY: &str = "domain:";

/// One Inbox mail, as far as sorting it into rows needs it.
pub(super) struct ScannedMail<'a> {
    pub id: i64,
    /// Lower-case address.
    pub sender: String,
    name: &'a str,
    pub subject: &'a str,
    pub is_reply: bool,
    pub unread: bool,
}

impl ScannedMail<'_> {
    pub fn automatic(&self) -> Group {
        classify(&self.sender, self.subject, self.is_reply)
    }

    fn matches(&self, filter: &str) -> bool {
        filter.is_empty()
            || self.sender.contains(filter)
            || self.subject.to_lowercase().contains(filter)
            || self.name.to_lowercase().contains(filter)
    }

    /// The name a group of this sender's mail goes by.
    fn shown_name(&self) -> &str {
        match self.name.trim() {
            "" => &self.sender,
            name => name,
        }
    }
}

/// What a grouped row says about itself.
#[derive(Debug, Serialize, PartialEq)]
pub struct SenderGroup {
    /// `sender:<address>` or `domain:<domain>`.
    key: String,
    by: &'static str,
    /// The sender's name, or the domain when its senders go by different names.
    label: String,
    count: usize,
    unread: usize,
}

struct GroupHead {
    key: String,
    name: String,
    one_name: bool,
}

pub(super) struct ListRow {
    /// Newest first.
    ids: Vec<i64>,
    unread: usize,
    pinned: bool,
    group: Option<GroupHead>,
}

impl ListRow {
    fn group(&self) -> Option<SenderGroup> {
        let head = self.group.as_ref()?;
        let domain = head.key.strip_prefix(DOMAIN_KEY);
        Some(SenderGroup {
            key: head.key.clone(),
            by: if domain.is_some() { "domain" } else { "sender" },
            label: match domain {
                Some(domain) if !head.one_name => domain.to_string(),
                _ => head.name.clone(),
            },
            count: self.ids.len(),
            unread: self.unread,
        })
    }
}

/// Makes rows of mail handed over newest first. A group takes the place of its
/// newest mail, so the list stays newest first.
#[derive(Default)]
pub(super) struct RowBuilder {
    rows: Vec<ListRow>,
    open_groups: HashMap<String, usize>,
    pub mails: usize,
}

impl RowBuilder {
    /// `pinned` mail takes its row to the top when the rows are finished that way.
    pub fn add(&mut self, mail: &ScannedMail, group_key: Option<String>, pinned: bool) {
        self.mails += 1;
        let place = group_key
            .as_ref()
            .and_then(|key| self.open_groups.get(key).copied());
        if let Some(at) = place {
            let row = &mut self.rows[at];
            row.ids.push(mail.id);
            row.unread += usize::from(mail.unread);
            row.pinned |= pinned;
            if let Some(head) = &mut row.group {
                head.one_name &= head.name == mail.shown_name();
            }
            return;
        }
        if let Some(key) = &group_key {
            self.open_groups.insert(key.clone(), self.rows.len());
        }
        self.rows.push(ListRow {
            ids: vec![mail.id],
            unread: usize::from(mail.unread),
            pinned,
            group: group_key.map(|key| GroupHead {
                key,
                name: mail.shown_name().to_string(),
                one_name: true,
            }),
        });
    }

    /// A grouped sender with a single mail keeps its ordinary row.
    pub fn finish(mut self, pinned_first: bool) -> Vec<ListRow> {
        for row in &mut self.rows {
            if row.ids.len() < 2 {
                row.group = None;
            }
        }
        if pinned_first {
            // Stable: pinned rows and the rest each stay newest first.
            self.rows.sort_by_key(|row| !row.pinned);
        }
        self.rows
    }
}

/// A mail in a list, with what Local Mail made of it and the row it belongs to.
#[derive(Serialize)]
pub struct ListedEmail {
    #[serde(flatten)]
    pub email: CachedEmail,
    /// The category chosen for this mail when its sender has none set.
    automatic: Group,
    #[serde(skip_serializing_if = "Option::is_none")]
    group_key: Option<String>,
}

/// One page of rows: its mails in list order, a group's newest mails together,
/// and what each group on the page says about itself.
#[derive(Serialize)]
pub struct RowPage {
    pub page: usize,
    pub page_count: usize,
    pub emails: Vec<ListedEmail>,
    pub groups: Vec<SenderGroup>,
}

/// Classic: the Inbox newest first, as rows.
#[derive(Serialize)]
pub struct ClassicInbox {
    /// Mails in the Inbox. Its pages are counted in rows, which can be fewer.
    count: usize,
    #[serde(flatten)]
    rows: RowPage,
}

impl CacheService {
    /// One page of the account's cached Inbox, newest first, with the mail of a
    /// grouped sender or domain as one row.
    pub async fn classic_inbox(
        &self,
        account_id: &str,
        page: usize,
        page_size: usize,
    ) -> Result<ClassicInbox, CacheError> {
        let store = self.sender_prefs(account_id).await?;
        let pool = self.db_pool.as_ref().ok_or(CacheError::NotInitialized)?;
        let mut tx = pool.begin().await?;
        let mut builder = RowBuilder::default();
        Self::scan_inbox(&mut tx, account_id, "", |mail| {
            builder.add(mail, store.group_key(&mail.sender), false);
        })
        .await?;
        let count = builder.mails;
        let rows = Self::page_of_rows(&mut tx, &builder.finish(false), page, page_size).await?;
        tx.commit().await?;
        Ok(ClassicInbox { count, rows })
    }

    /// Hands every mail of the account's cached Inbox that passes `filter` to
    /// `each`, newest first. `filter` is lower case; empty passes everything.
    /// Snoozed mail is left out until it is back, and is then as new as its return.
    pub(super) async fn scan_inbox(
        tx: &mut Transaction<'_, Sqlite>,
        account_id: &str,
        filter: &str,
        mut each: impl FnMut(&ScannedMail),
    ) -> Result<(), CacheError> {
        let mut rows = sqlx::query(
            "SELECT e.id, e.from_address, e.from_name, e.subject, e.in_reply_to, e.flags
             FROM emails e JOIN folders f ON f.id = e.folder_id
             LEFT JOIN snoozes s ON s.account_id = f.account_id AND s.message_id = e.message_id
             WHERE f.account_id = ? AND f.name = 'INBOX' COLLATE NOCASE
               AND (s.id IS NULL OR s.returned_at IS NOT NULL)
             ORDER BY COALESCE(s.returned_at,e.date,e.internal_date) DESC, e.uid DESC",
        )
        .bind(account_id)
        .fetch(&mut **tx);
        while let Some(row) = rows.try_next().await? {
            let field = |name: &str| row.get::<Option<&str>, _>(name).unwrap_or_default();
            let mail = ScannedMail {
                id: row.get("id"),
                sender: field("from_address").trim().to_lowercase(),
                name: field("from_name"),
                subject: field("subject"),
                is_reply: !field("in_reply_to").trim().is_empty(),
                unread: !field("flags").contains(SEEN_FLAG),
            };
            if mail.matches(filter) {
                each(&mail);
            }
        }
        Ok(())
    }

    /// Cuts `rows` into pages of `page_size` and decodes the mails of one page.
    /// A page past the end answers the last page.
    pub(super) async fn page_of_rows(
        tx: &mut Transaction<'_, Sqlite>,
        rows: &[ListRow],
        page: usize,
        page_size: usize,
    ) -> Result<RowPage, CacheError> {
        let page_size = page_size.max(1);
        let page_count = rows.len().div_ceil(page_size).max(1);
        let page = page.clamp(1, page_count);
        let start = (page - 1) * page_size;
        let shown = &rows[start.min(rows.len())..rows.len().min(start + page_size)];
        let mut ids = Vec::new();
        let mut group_keys: HashMap<i64, &str> = HashMap::new();
        for row in shown {
            let listed = match &row.group {
                Some(head) => {
                    let listed = &row.ids[..row.ids.len().min(GROUP_OPEN_ROWS)];
                    group_keys.extend(listed.iter().map(|id| (*id, head.key.as_str())));
                    listed
                }
                None => &row.ids[..],
            };
            ids.extend_from_slice(listed);
        }
        let mut emails = Vec::with_capacity(ids.len());
        if !ids.is_empty() {
            let mails = sqlx::query(
                "SELECT e.* FROM json_each(?) j JOIN emails e ON e.id = j.value ORDER BY j.key",
            )
            .bind(serde_json::to_string(&ids)?)
            .fetch_all(&mut **tx)
            .await?;
            for mail in mails {
                let email = Self::decode_list_email(mail);
                let text =
                    |value: &Option<String>| value.as_deref().unwrap_or_default().to_string();
                let automatic = classify(
                    &text(&email.from_address).trim().to_lowercase(),
                    &text(&email.subject),
                    !text(&email.in_reply_to).trim().is_empty(),
                );
                let group_key = group_keys.get(&email.id).map(|key| key.to_string());
                emails.push(ListedEmail {
                    email,
                    automatic,
                    group_key,
                });
            }
        }
        Ok(RowPage {
            page,
            page_count,
            emails,
            groups: shown.iter().filter_map(ListRow::group).collect(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mail<'a>(id: i64, sender: &str, name: &'a str, unread: bool) -> ScannedMail<'a> {
        ScannedMail {
            id,
            sender: sender.to_string(),
            name,
            subject: "",
            is_reply: false,
            unread,
        }
    }

    fn ids(rows: &[ListRow]) -> Vec<Vec<i64>> {
        rows.iter().map(|row| row.ids.clone()).collect()
    }

    #[test]
    fn a_group_takes_the_place_of_its_newest_mail() {
        let mut builder = RowBuilder::default();
        let shop = || Some("domain:shop.example.test".to_string());
        builder.add(&mail(1, "jo@example.test", "Jo", true), None, false);
        builder.add(
            &mail(2, "orders@shop.example.test", "Shop Orders", true),
            shop(),
            false,
        );
        builder.add(&mail(3, "pat@example.test", "Pat", false), None, false);
        builder.add(
            &mail(4, "tracking@shop.example.test", "Shop Tracking", false),
            shop(),
            false,
        );
        builder.add(
            &mail(5, "orders@shop.example.test", "Shop Orders", true),
            shop(),
            false,
        );
        assert_eq!(builder.mails, 5);
        let rows = builder.finish(false);
        assert_eq!(ids(&rows), [vec![1], vec![2, 4, 5], vec![3]]);
        assert_eq!(rows[0].group(), None);
        assert_eq!(
            rows[1].group(),
            Some(SenderGroup {
                key: "domain:shop.example.test".into(),
                by: "domain",
                label: "shop.example.test".into(),
                count: 3,
                unread: 2,
            })
        );
    }

    #[test]
    fn a_group_goes_by_its_senders_name_and_a_lone_mail_is_no_group() {
        let mut builder = RowBuilder::default();
        let news = || Some("sender:news@example.test".to_string());
        builder.add(
            &mail(1, "news@example.test", " Daily News ", false),
            news(),
            false,
        );
        builder.add(
            &mail(2, "news@example.test", "Daily News", false),
            news(),
            false,
        );
        builder.add(
            &mail(3, "quiet@example.test", "", false),
            Some("sender:quiet@example.test".into()),
            false,
        );
        let rows = builder.finish(false);
        let group = rows[0].group().unwrap();
        assert_eq!(
            (group.by, group.label.as_str(), group.unread),
            ("sender", "Daily News", 0)
        );
        assert_eq!(rows[1].group(), None);
    }

    #[test]
    fn pinned_rows_come_first_only_when_asked() {
        let rows = |pinned_first| {
            let mut builder = RowBuilder::default();
            builder.add(&mail(1, "jo@example.test", "Jo", true), None, false);
            builder.add(&mail(2, "bank@example.test", "Bank", true), None, true);
            builder.add(&mail(3, "pat@example.test", "Pat", true), None, false);
            builder.add(&mail(4, "boss@example.test", "Boss", true), None, true);
            ids(&builder.finish(pinned_first))
        };
        assert_eq!(rows(true), [vec![2], vec![4], vec![1], vec![3]]);
        assert_eq!(rows(false), [vec![1], vec![2], vec![3], vec![4]]);
    }
}
