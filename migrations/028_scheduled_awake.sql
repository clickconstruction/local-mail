-- Only messages explicitly selected by the user can prevent idle sleep.
CREATE TABLE IF NOT EXISTS scheduled_awake (
    queue_id INTEGER PRIMARY KEY REFERENCES scheduled_mail(queue_id) ON DELETE CASCADE
);
