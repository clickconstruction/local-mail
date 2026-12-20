# Account sync

Account sync keeps one person's mail accounts and saved sign-ins in step between
their computers. Set an account up once; on the next computer, sign in to Todo
Tooling, type the recovery key, and the accounts are there, Google and Microsoft
sign-ins included.

## How it works

- Local Mail puts the accounts in one bundle: their settings, passwords and
  sign-in tokens, the default account, and the Google and Microsoft sign-in
  registrations they were made with.
- The bundle is encrypted on the computer with the **vault key** (AES-256-GCM,
  the same code that encrypts account passwords at rest). The vault key is 32
  random bytes. It is kept on the computer, encrypted like every other secret,
  and shown to its owner as the **recovery key**: 16 groups of four characters.
- The encrypted bundle is kept in the owner's Todo Tooling account. Todo Tooling
  never gets the key, so it holds something it cannot read. Local Mail reaches it
  with a token of its own kind, which opens the vault and nothing else in Todo
  Tooling. The token that sends task cards is a different one and does not open
  the vault.
- Each computer still talks to the mail providers on its own. Nothing about the
  mail itself goes through Todo Tooling.

## Using it

On the dashboard's Connect screen, under **Account sync** (on a computer with no
mail account yet, the Accounts screen's "Bring your accounts over" link opens it):

1. **Sign in to Todo Tooling.** The email and password are sent to Todo Tooling
   once, to make this computer its own vault token, and are not kept. The
   token can not read or change tasks. Connecting Todo Tooling for task cards,
   in the section above, is a separate choice with its own token.
2. **On the first computer, make a recovery key** and keep it somewhere safe. It
   is the only way to open the accounts on another computer. Nobody can recover
   it, Todo Tooling included.
3. **On every other computer, enter that recovery key.**
4. Turn on **Keep accounts in sync**, or press **Sync now**.

Without Todo Tooling at all, **Export accounts to a file** and **Import accounts
from a file** move the same encrypted bundle by hand. The file opens only with
the recovery key it was made with.

## The rules of a sync

- An account is known by its address. A new computer takes every account in the
  vault, and the first computer's default account.
- Where two computers changed the same account, the settings changed last win.
- A refreshed sign-in token is not a change. Each computer keeps the token it
  has, and the vault's copy is replaced only once it is 30 days old, or when
  **Send this computer's sign-ins** is pressed. Without this, two computers
  would overwrite each other every hour.
- Removing an account removes it from this computer only; the others keep it.
  **Remove an account from every computer** removes it everywhere.
- Every write to the vault names the revision it replaces. If another computer
  wrote first, the sync is planned again. A vault older than one this computer
  has already seen is refused.
- A sign-in registration that arrives on a computer with none is used after
  Local Mail is reopened. A computer's own registration is never replaced.

## What to know

- Whoever has the recovery key and a vault token for the Todo Tooling account
  can read the accounts. Revoke a lost computer's token in Todo Tooling, under
  Settings, where it is listed as "Local Mail account sync on" that computer.
- **Sign out of account sync**, under More, hands this computer's token back and
  turns sync off here. Accounts stay, and the other computers carry on.
- Removing an account does not sign it out at Google or Microsoft. To cut off a
  lost computer, also remove Local Mail's access in the Google or Microsoft
  account's security settings, then sign in again on the computers you keep.
- Google allows 100 saved sign-ins per account for one registration, and signs
  out everyone using a registration that is still in "Testing" after 7 days.
- Deleting the vault empties it at Todo Tooling and turns sync off on this
  computer. Accounts stay on every computer. A computer that still has sync on
  will write a new vault.

## For developers

- Server: `src/dashboard/services/vault/` (`key`, `bundle`, `merge`, `remote`,
  `sign_in`, `sync`, `worker`, `registrations`), routes under
  `/api/dashboard/vault` in `src/dashboard/api/handlers/vault.rs`, state in the
  `vault_state` table (migrations 027 and 028).
- Todo Tooling: the `mail_vaults` table and the functions `mail_vault_get`,
  `mail_vault_put`, `mail_vault_delete` and `mail_vault_sign_out`, called over
  its REST API with the public key and the token as an argument. They take only
  a token with scope `vault`.
- Settings: `TODO_TOOLING_API_URL`, `TODO_TOOLING_API_KEY`, `VAULT_SYNC_MINUTES`,
  `VAULT_COMPUTER_NAME` (see `.env.example`).
- Tests: `tests/unit/vault_merge_tests.rs` and `tests/unit/vault_sync_tests.rs`,
  the second with two computers and a stand-in Todo Tooling
  (`tests/unit/vault_stand_in.rs`).
