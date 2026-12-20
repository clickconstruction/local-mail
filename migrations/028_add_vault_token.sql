-- Account sync: this computer's own Todo Tooling token for the vault. It is a
-- token that reaches the encrypted vault and nothing else, made when the person
-- signs in to account sync here, and kept apart from the Todo Tooling connection
-- that sends task cards.
ALTER TABLE vault_state ADD COLUMN token TEXT; -- encrypted like account passwords
