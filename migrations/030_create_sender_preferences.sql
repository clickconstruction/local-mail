-- Sender controls: what the owner decided about a sender's mail in the Inbox.
-- Only how the Inbox is shown changes; no mail moves and nothing is sent to the
-- mail server. A sender with no row, and a row's NULL or 0, means automatic.

CREATE TABLE IF NOT EXISTS sender_preferences (
    account_id TEXT NOT NULL,
    sender_address TEXT NOT NULL,           -- lower case
    category TEXT,                          -- people | notifications | newsletters
    grouped BOOLEAN NOT NULL DEFAULT 0,     -- one row for all of this sender's mail
    priority BOOLEAN NOT NULL DEFAULT 0,    -- marked, and on top of People while unread
    with_people BOOLEAN NOT NULL DEFAULT 0, -- listed with People, whatever its category
    notify BOOLEAN,                         -- NULL: people and priority senders notify
    updated_at TIMESTAMP NOT NULL,
    PRIMARY KEY (account_id, sender_address)
);

-- Domains whose mail is one row. A domain also covers its subdomains.
CREATE TABLE IF NOT EXISTS grouped_sender_domains (
    account_id TEXT NOT NULL,
    domain TEXT NOT NULL,                   -- lower case
    updated_at TIMESTAMP NOT NULL,
    PRIMARY KEY (account_id, domain)
);
