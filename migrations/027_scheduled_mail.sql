-- A held message is never "pending", even when an older worker opens this cache.
CREATE TABLE IF NOT EXISTS scheduled_mail (
    queue_id INTEGER PRIMARY KEY REFERENCES outbox_queue(id) ON DELETE CASCADE,
    request_id TEXT NOT NULL UNIQUE,
    send_at_ms INTEGER NOT NULL,
    in_reply_to TEXT,
    thread_refs TEXT
);
CREATE INDEX IF NOT EXISTS scheduled_mail_due ON scheduled_mail(send_at_ms);
