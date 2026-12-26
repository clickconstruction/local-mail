-- Snooze: mail put away until later. The mail itself stays in the Inbox on the mail
-- server; this table hides it on this computer until its time, and remembers that it
-- came back so it can be shown at the top again.

-- One row per snoozed mail. The Message-ID finds the mail: a UID changes when mail moves.
CREATE TABLE IF NOT EXISTS snoozes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    wake_at TIMESTAMP NOT NULL,         -- RFC 3339 UTC: when it is due back
    created_at TIMESTAMP NOT NULL,
    returned_at TIMESTAMP,              -- set once it is back; the Inbox sorts it by this
    returned_because TEXT,              -- time | reply | asked
    seen_at TIMESTAMP,                  -- set once the owner has opened it since
    missed BOOLEAN NOT NULL DEFAULT 0,  -- its time passed while the app was not running
    UNIQUE (account_id, message_id)
);

CREATE INDEX IF NOT EXISTS idx_snoozes_account_asleep
    ON snoozes (account_id, returned_at, wake_at);
