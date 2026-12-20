-- Account sync: what this computer keeps about the encrypted vault of mail
-- accounts it shares with the owner's other computers. One row at most.
CREATE TABLE IF NOT EXISTS vault_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    vault_key TEXT,                          -- the key that opens the bundle, encrypted like account passwords
    is_on BOOLEAN NOT NULL DEFAULT 0,        -- whether this computer syncs on its own
    revision INTEGER NOT NULL DEFAULT 0,     -- the newest vault revision this computer has seen
    known_accounts TEXT NOT NULL DEFAULT '{}', -- JSON by address: settings fingerprint and when they changed
    registrations TEXT,                      -- sign-in registrations that arrived by sync (encrypted JSON)
    synced_at TIMESTAMP,                     -- when the last sync finished
    last_error TEXT                          -- what the last sync said, if it failed
);
