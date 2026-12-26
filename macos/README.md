# Local Mail (RustyMail for Mac)

Local Mail runs the RustyMail server and dashboard together on your Mac. Add your email accounts in the dashboard.

The Apple silicon preview requires macOS 14 or later. It is ad-hoc signed and has no Apple notarization. macOS may block it. Use a separate test Mac or macOS user account if you already use a differently signed build. The preview uses the same local data directory, and changing signatures can interrupt Keychain access. You supply your own provider registrations for Google and Microsoft.

```bash
bash macos/scripts/build-app.sh
```

To install it into Applications (this quits the running copy, replaces it and opens
the new one):

```bash
bash macos/scripts/install-app.sh
```

## What it does

- Starts the bundled `rustymail-server` on this Mac and stops it and any sync it
  started when the app quits. Closing the window keeps it running.
- Makes an API key and an encryption key on first launch and keeps them in the login
  keychain (service "RustyMail app"). Account passwords are encrypted with the second.
- Keeps everything it writes in `~/Library/Application Support/RustyMail`
  (`config/accounts.json`, `data/email_cache.db`, `logs/server.log`). A `.env` file put
  there is read by the server for any setting the app does not set itself.
- Select a message in Mail and click **Ask** beside search (⇧⌘K). Ask reads an
  excerpt of this message only. In Search it reads the first match from each of
  the top five conversations across accounts. Questions go to the selected local
  model only when submitted. Check answers against the listed sources. The model
  can miss details or cite the wrong message. Escape closes Ask. On other screens
  the button offers the Assistant, setup or a way to add a mail account.
  For local setup, start Ollama or model_serve with a chat model, then select
  **Ask → Set up on this Mac** (or **On this Mac** in the menu). Choose an assistant model and click **Apply and Restart**.
  **Ask → Claude Code** opens the setup instructions. Opening these settings
  does not grant access or send mail. Messages Claude reads go to Anthropic.
- Connect → Set up Claude Code opens Settings → Claude, where you can copy the one command that connects Claude Code to the server.
- Process → Suggested moves (⇧⌘T) runs the bundled `rustymail-triage`: the report, Propose, and Apply Moves.
- Outlook.com, Hotmail and Microsoft 365 accounts no longer accept a password; they
  sign in on Microsoft's page, which opens inside the window when you add such an
  account. A build that comes with a Microsoft registration needs nothing set up;
  Settings → Microsoft is where someone enters their own instead.
- Settings → Models finds a local Ollama server and lets you choose models. Without one,
  mail, search and Claude still work.


## Sharing a Mac

Each macOS login runs its own server. Switching users leaves that server running.
If port 9467 is busy and this login has no saved port, Local Mail tries another
port and remembers it after a successful start.

If a saved port is busy, choose **Use Another Port** to save a working replacement
for this login. You can also set a port in **Settings → General**. To keep the
original port, wait until it is free and choose **Try Again**. After a port
change, update any external tools or sign-in redirects that use the old port.

## Microsoft accounts (Outlook.com, Hotmail, Microsoft 365)

Microsoft refuses a password for mail, so these accounts sign in on Microsoft's own page:
Open Accounts → Add Account and enter your email address. Local Mail looks up the
domain when you leave the field or pause typing. Choose **Sign in with Microsoft**
when it appears. Looking up settings alone does not save an account.

That runs through an app registration with Microsoft. A build can come with one, and then
there is nothing to set up, on any user account of the Mac:

- `scripts/build-app.sh` puts a client ID into the app when `MICROSOFT_CLIENT_ID` is set
  or the file `macos/microsoft-client-id` holds one. A client ID is not a secret.
- The registration must be of the desktop kind (below), which has no client secret. The
  app never ships a secret.
- Everyone using that build signs in through that one registration. Microsoft's
  permission page shows its name, marked unverified until its owner completes
  Microsoft's publisher verification, and a company's administrator may block an
  unverified app for work accounts. Mail and tokens stay on each person's Mac.

A build without a client ID, or a person who prefers their own registration (Settings →
Microsoft → **Use my own Microsoft registration**), makes one once:

1. Sign in at <https://entra.microsoft.com>. A personal Microsoft account on its own is
   turned away ("Selected user account does not exist in tenant 'Microsoft Services'"),
   because it has no directory to register an app in. Signing up for a free Azure
   account at <https://azure.microsoft.com/free> with the same Microsoft account gives
   it one; Microsoft asks for a phone number and a credit or debit card to check
   identity. A Microsoft 365 work account already has a directory.
2. **Entra ID › App registrations › New registration.** Give it a name. Under
   **Supported account types** choose **Any Entra ID Tenant + Personal Microsoft
   accounts**. Select **Register** and note the **Application (client) ID**.
3. **Manage › Authentication › Add Redirect URI › Mobile and desktop applications.**
   Enter the redirect URI that Settings → Microsoft shows
   (`http://localhost:9467/api/dashboard/oauth/callback/microsoft` on the default port)
   in the custom field and select **Configure**. Microsoft takes one address under one
   platform only ("Redirect URIs must have distinct values").
4. In Local Mail, Settings → Microsoft: enter the client ID, then **Apply and Restart**.

A registration whose redirect URI is under **Web** works too, but needs a client secret
(**Certificates & secrets › New client secret**, at most 24 months) pasted into the same
settings tab; it goes to the login keychain of that user account only.

If Microsoft's page refuses the permissions, add them to the registration under
**API permissions › Add a permission › Microsoft Graph › Delegated permissions**:
`IMAP.AccessAsUser.All`, `SMTP.Send` and `offline_access`.

## Layout

| Path | What |
| --- | --- |
| `Sources/RustyMailShell` | Everything testable without a window: paths, settings, keys, the server's environment, starting and stopping it |
| `Sources/RustyMail` | The SwiftUI app: dashboard web view, Settings, Suggested moves |
| `Tests/RustyMailShellTests` | `swift test` |
| `scripts/build-app.sh` | Rust programs + dashboard + Swift app → one signed bundle |
| `scripts/install-app.sh` | Replaces the copy in `/Applications` with the build and opens it |
| `scripts/release.sh` | Zips the bundle; publishes only with `--publish owner/repo` |
| `scripts/make-icon.swift` | Draws `Resources/AppIcon.icns` |
| `scripts/whats-new.sh` | Lists what has landed on `main` that a copy of the app does not have |

## Versions and builds

The window's bottom bar ends with which copy is running, for example `v0.1.0 · build 840 · 48ec127`.

- **Version** (`v0.1.0`) is `CFBundleShortVersionString` in `Resources/Info.plist`. Raise it by hand when a release is worth a new name.
- **Build** (`840`) is never raised by hand. `scripts/build-app.sh` sets it to the number of commits the app was built from, so it goes up with every change that lands, and a build from `main` carries the commit count GitHub shows for `main`. The number in `Resources/Info.plist` is used only outside a full git checkout.
- **Commit** (`48ec127`) is the exact code. A `+` after it means the app's files had changes that were not committed when it was built. Two branches can reach the same build number; the commit tells them apart.

Hover over the label for when the copy was built. To see what a copy lacks:

```bash
git fetch
bash macos/scripts/whats-new.sh            # the copy in /Applications against origin/main
bash macos/scripts/whats-new.sh bc911fc    # a copy built from that commit
```

Copies from before this label (build 50 and earlier) name no commit, so name it yourself.

## Limits

- Built for the processor of the Mac that builds it, and not notarized.
- Mail syncs and Claude can connect only while the app is open.

## Ask about an email

In the Mac reader, open a message in Mail, Process or Search. Expand **Message actions**. Choose **Find a time**, **File a copy** (messages with attachments) or **Draft a task**. Add related mail by searching all synced accounts and choosing individual messages. Expand the numbered sources to review the excerpts. Each suggestion stays with that account, folder, message and action in the current dashboard session.

- Local mode uses the Ollama chat model chosen in Settings → Models. **Enter manually** also works without a model.
- Online mode is optional. Each request shows the text going to the Anthropic Messages API (Claude Sonnet 4.6) for approval. Usage can incur charges. The prompt includes the selected excerpts, up to 5,000 characters each, and the filename for filing. Calendar contents and attachment bytes stay out of the request. The server's existing local-only processing rule is unchanged.
- For scheduling, review the proposed shared window and duration in Mac local time. EventKit checks busy periods on calendars configured in Calendar. A hold is saved to the default calendar only after confirmation. It sends no invitations. The default calendar may be shared.
- For filing, edit the suggested name and subfolders. Choose a destination in Finder, including a synced folder provided by Google Drive, iCloud Drive or OneDrive. Confirm the final path. Existing files are never replaced. Search filed copies by path or text in the first 60 pages of text-based PDFs. Only paths are catalogued locally. Copies moved outside the app may need to be found in Finder. The filing tool handles common documents and images up to 20 MiB. Use Download for other formats.
- Todoist uses its own API, separate from Todo Tooling. Check the title, date and action before sending. The task includes a private Local Mail link to the original account, folder and UID on this Mac. Moving mail can break that link. Marking a task done completes it in Todoist.
- Enter API credentials only in the Mac confirmation dialog. They are kept in memory. Clear them below the action panel or quit the app. No cloud service is needed to search local mail.

Suggested verification with disposable test accounts and files

1. Open two messages with the same UID in different accounts and switch back after asking. Check the sources and ask again.
2. Include two related messages and a calendar conflict. Reject the hold first, then add and remove a test hold.
3. Save a text-based PDF, find a word inside it and reveal the result in Finder. Try saving it again without overwriting it.
4. Decline an online request, then test a Todoist task, its return link and completion with a test account.

## Gmail and Google Workspace

Create a Google Cloud **Desktop app** client for Local Mail, with an External
audience for accounts outside one organization. Declare openid, userinfo.email
and https://mail.google.com/ in Data Access. Add each tester under Audience
while testing. Download the Desktop app JSON once. In Add Account, enter a
Google address and select **Choose setup file…**. The native file picker
imports the client into the macOS login Keychain. The local service restarts
and restores the account form. Settings → Google also supports importing
the file. Keep the same Google project, desktop client, Mac signing identity
and Application Support folder across builds. Keep client files out of Git.
The [Google sign-in button](https://developers.google.com/identity/branding-guidelines)
uses Google's preapproved light pill artwork bundled with the dashboard.

In Accounts, enter the primary email address and choose **Sign in with Google**.
For domains behind a mail gateway, choose **Use Google Workspace for this address**.
Finish in the system browser and return to Local Mail. The app requests offline
access and full mail access for IMAP and SMTP. Workspace administrators can
restrict access. An External app in Testing receives seven-day mail grants.
Before relying on long-lived access, review the audience and publishing status
with the project owner. See [Google desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app)
and [Gmail scopes](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol).

### Moving the mail window

The Mac window controls, Local Mail title, search and account controls share one row.
Drag the Local Mail title to move the window. Double-click the title to zoom.
Browser windows and the separate reader keep their own headers.

### Inbox activity

The single-line bottom bar shows the rolling last hour and the age of the last completed Inbox check.
Click the count for the last 24 hours, a breakdown by active account, the check schedule,
and local server and model details. These counts use the provider’s arrival time for mail
still in cached inboxes. They include read messages and exclude mail with no delivery time.
Archiving or moving mail out of the inbox reduces the count. The footer checks only the local
cache, every 30 seconds while active and every minute in the background. A new optional
SQLite index speeds up delivery-time queries without changing the migration version.

A quiet check updates the completion time. A failed check or a check overdue by more than
two intervals is flagged even when another account is current. After reopening, allow one
interval for the next scheduled check.

Downloads start paused. Choose **Resume** at the start of the bottom bar, beside the
status it changes, or in **Settings → General**. Save unfinished work before confirming,
since the mail window reloads. Local Mail checks all connected accounts now and on the
configured schedule while running. **Pause** takes the same place while downloads are on,
and keeps sign-in and cached mail. Both choices persist across launches. Cancel leaves
things as they are.

Rest the pointer on Resume or Pause, or Tab to it with Keyboard navigation on, for a card
that says how things stand and what the button will do: ask to confirm, reload the mail
window, then check or stop. The card goes when the pointer leaves, on any key or on a
click. Until an account is connected the bar points to Accounts and Resume is not
highlighted; an account added after resuming starts downloading as soon as it connects.

### Inbox views

With an account connected, Local Mail opens **Mail** even when downloads are
paused. **Classic** lists the cached Inbox newest first. **Focus** uses local
sender, reply and subject rules to show People first, then Notifications and
Newsletters. Each section has its own pages. The dashboard remembers the view.
**Process** still offers one-at-a-time and batch decisions.

### Sender settings

Each sender can be shown your way in the Inbox. Point at a message, open its **…**
menu and choose **Sender settings**, or open a message and press the sender's name
(or **W**). A grouped row has its own **…** button for the same menu. The menu shows
how much mail you have exchanged with them, starts a **New mail** to them, opens
**Their mail** in Search, and holds five settings:

- **Category**: People, Notifications or Newsletters. **Automatic** goes back to
  what Local Mail works out by itself.
- **Group**: one row for all their Inbox mail, **By sender** or **By domain**.
  The row shows how many mails it holds and how many are unread; press it to see
  the newest five and a link to all of them in Search. Shared mail providers
  cannot be grouped by domain.
- **Priority**: marks their mail, lists it with People, and keeps it on top in
  Focus while it is unread.
- **Show with People**: lists their mail with People in Focus without changing
  its category.
- **Notify me**: whether a new mail from them is announced by a macOS
  notification. Left alone, senders in People and priority senders notify, and
  notifications and newsletters stay quiet; the switch wins either way.
  **Show with People** does not make a sender notify.

The button beside **Classic** and **Focus** lists every sender you have adjusted,
each with **Reset**. Settings are per account and are kept by the Local Mail
server on this Mac, so they survive a restart and a cleared browser. None of
them moves, marks or deletes mail. Sender choices made in an earlier version are
taken over the first time the Inbox opens.

#### New-mail notifications

Local Mail posts one notification for each new mail in an Inbox whose sender
notifies. It shows the sender's name and the subject, never the body. Click it
to open that mail in the mail window, also when the window was closed.

- Only mail that is new counts: downloaded while Local Mail is open, still
  unread, and arrived within the last day. Mail that was already on this Mac,
  mail read on another device before it was downloaded, and mail that arrived
  before the account was added here are never announced. Other folders never
  notify. Snoozed mail is not announced while it is away, and its return is
  not a notification.
- macOS asks whether Local Mail may send notifications the first time such a
  mail arrives, not when the app starts. **Settings → General → Notifications**
  shows what macOS allows, asks for it earlier if you like, and links to System
  Settings when notifications are turned off there. Sound and banner style are
  set in System Settings.
- While downloads are paused nothing is announced. After **Resume Downloads**,
  mail that arrived in the meantime is announced as it is downloaded.
- Notifications need Local Mail to be open; a closed window is fine, a quit app
  is not. The app asks its own server on this Mac twice a minute, which reads
  only the mail already downloaded and contacts no mail provider.

The server decides which mail notifies, so the rule is the same wherever it is
read (`GET /api/dashboard/inbox/new-mail`). `NEW_MAIL_NOTIFY_WINDOW_SECONDS`
changes how long after it arrived a mail still counts as new. The dashboard
shows **Notify me** only when built with `VITE_SENDER_NOTIFICATIONS=true`, as
`scripts/build-app.sh` does.

### Folders beside the mail list

Drag the bar between the folders and the mail list to make the folders wider or
narrower. Drag it far to the left to hide them, and back to the right to show them.
**Hide folders**, below the last folder, puts them away with one press. Pressing
**Mail** in the rail while you are already on Mail hides and shows them, and the small
arrow on that button says which. The width and whether the folders show
are remembered.

### Smart suggest

A mail left open for five seconds gets a small card in the reader's bottom right
corner: **Suggest a next action?** Press **Suggest** and the assistant model on this Mac
reads the mail and names one next action with its reason: reply, forward, make it a
task, find a time to meet, delete it, or nothing to do. The card then carries one button
that starts that action. Nothing is asked of the model before you press Suggest, and
nothing is done to the mail before you press the button. Delete moves the mail to the
trash folder with the same Undo as the Delete key.

The sparkle in the bar above a mail turns smart suggest off and on, and so does **Turn
off** on the card. The choice is remembered. It needs an assistant model chosen in
Settings → Models; without one the card says so and opens that window. It shows beside
the mail list only, not on the Search or Process screens.

### Reading modes

The three-part switch above a message sets how every message opens. The choice is
remembered.

- **Full** shows each message as it was sent, images included. A sender can tell when
  you open a message, because its images load from their server.
- **Safe** is the default. Messages keep their layout, and images are held back until
  you choose **Show images** for that message. Images a message would load as a
  background are held back too.
- **Very safe** shows plain text only. A link shows the address it really goes to. A
  message sent without a plain-text part has its words taken from its layout, without
  showing it.

**Show images**, **HTML** and **Plain text** change the open message only. The next
message opens as the mode says.

### Reading and printing mail

In Mail and Process, use **Pop out** to keep a read-only copy of a message open while moving through the inbox. Each copy has its own **Keep on Top** checkbox. **Full screen** opens a separate reader that closes when you exit full screen. Both views use the displayed message without fetching remote images. Some images may appear as text labels.

Use **Print** or **⌘P** to open the Mac print dialog. The handoff includes the subject, sender, recipients, date and message text. It omits images, attachments and app controls. You can save a PDF or cancel in the dialog.

### Quick actions on a message

Point at a message in the list and a strip of buttons appears over the end of its
subject and preview: **Reply**, **Add to Tasks**, **Move to folder**, **Delete** and a
**…** menu. In the Inbox and the Snoozed list there is also **Snooze**, before Move to
folder. The sender and date stay where they are. Pointing at a button writes its name
and key beside the strip. The **…** menu lists every action with its key. Tab reaches the
strip from the keyboard. When the list is dragged narrow the strip keeps **Delete** and
**…**.

| Key | Action |
| --- | --- |
| **R** | Reply. Opens the compose window with the sender and subject filled in. |
| **G** | Forward. |
| **T** | Add to Tasks. The subject becomes the task and the message stays where it is. |
| **D** | Waiting on someone. Asks who, as **Delegate** does in Process. |
| **S** | Snooze, in the Inbox. Opens the list of times. In the Snoozed list it changes the time, and the **…** menu has **Back to Inbox now**. |
| **F** | Move to folder. Opens the folder list; Tab and Return choose from the keyboard. |
| **Delete** | Move to the trash folder. |

The letters other than **S** are the same as in **Process**. A key acts on the open message. While the
pointer or the keyboard is on another message's strip, it acts on that message, so the key
shown beside a button is true for the row it is shown on. Add to Tasks, Waiting on
someone, Move to folder and Delete each show a one-line notice with **Undo**. The keys do
nothing while you are typing in a field, with Command, Control or Option held, or while
a compose window, a dialog or a menu is open. In the preview that a double-click opens,
only Delete and **S** act.

### Deleting mail

With a message open, press **Delete** (or fn-Delete) to move it to the account's trash
folder. The next message in the list opens in its place. **Delete** on a row's strip does
the same. A one-line notice appears at once with an **Undo** button, and stays for eight
seconds, or longer while the pointer is on it. Undo puts the message back and opens it
again. Nothing is deleted permanently this way. A message already in the trash folder asks
for confirmation first, and that deletion cannot be undone. The key does nothing while you
are typing in a field.

## Share an account listing on this Mac

In each login, open **Settings → Sharing** and enter the other person's Mac login
name. Save and confirm. In the account menu choose **Manage Accounts**. Click
**Share** beside an account or select **Shared on this Mac** while adding one.
New and existing accounts start private. Each approved person uses **Connect**
and signs in with their own provider access. The app never adopts an existing
account just because the email addresses match.

The owner's **Shared → Stop sharing** removes the listing and keeps the owner's
mail. Removing the owner's account also withdraws it. The other login pauses
only connections made through the listing at its next check (normally within
a few seconds while running, or on next launch). Cached history remains. If the
same login shares the address and provider again, choose **Resume sync** to use
the saved connection. Removing a recipient's local copy affects that login only
and uses the usual local data deletion confirmation. Pausing does not revoke
access at the provider or retract copies of mail.

Each login writes an atomic, owner-only snapshot in /Users/Shared with read
permission for the selected logins. The list contains opaque IDs, email
addresses and provider categories. Local bindings and settings stay under
the login's own Application Support folder. Removing a login from Settings
withdraws access to the list. Clearing the field disables sharing. The same
audience applies to all listings you share.

For a cross-login smoke test, compile Tests/SharingProbe/main.swift with
Sources/RustyMailShell/SharedDirectory.swift. In each login run the resulting
program with the same three arguments, a fresh UUID followed by the two login
names in identical order. Start the first login first. This exercises publishing,
read-only peer access and withdrawal in a separate test namespace using only
example.test addresses.
