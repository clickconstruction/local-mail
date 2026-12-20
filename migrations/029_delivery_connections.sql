-- No server is contacted until a user explicitly pairs this mailbox.
CREATE TABLE IF NOT EXISTS delivery_connections (
    account_email TEXT PRIMARY KEY REFERENCES accounts(email_address) ON DELETE RESTRICT,
    connection_id TEXT NOT NULL UNIQUE,
    endpoint TEXT NOT NULL,
    kind TEXT NOT NULL,
    token TEXT NOT NULL
);
