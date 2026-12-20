# Local Mail delivery server

This optional service handles Send Later while the Mac is asleep or closed. The Mac stays the default. Only messages explicitly scheduled on the server leave the local outbox workflow. The server gets the recipients (including Bcc), subject, message body and any reply headers. It can read those messages and send as the connected mailbox. It does not need the local mail database or a login to the Mac.

## Choose a host

| Deployment | What stays running | Outgoing mail |
| --- | --- | --- |
| Docker | A separate machine running the supplied service and PostgreSQL | Microsoft Graph, Gmail API or one SMTP mailbox |
| Supabase | A dedicated project with the supplied function, database migration and Cron | Microsoft Graph or Gmail API |
| Managed | A separately operated deployment with Stripe enabled | Microsoft Graph or Gmail API |

A project on Supabase Cloud is hosted by Supabase. To run all the infrastructure yourself, use Docker on an always-on machine. Running Docker on the same sleeping laptop cannot solve the sleep problem.

### First, configure your sending account

1. From this folder run `./setup.sh docker` or `./setup.sh supabase`. Enter the public HTTPS address of the delivery service and the exact addresses authorized to pair. Use a dedicated host or project. For Supabase, use `https://PROJECT_REF.supabase.co/functions/v1/delivery`.
2. The script creates a private `.env` with new encryption and scheduler keys. Keep a secure backup separate from the database. Replacing DELIVERY_KEY makes existing messages and authorizations unreadable. Never put this file in Git or give it to a desktop user.
3. Choose at least one sending provider below. Register the redirect printed by the script as a **Web** redirect. Use a separate server OAuth registration. Keep the app secret on the server.
   - **Microsoft** — Register a web app supporting the desired personal and organizational accounts. Grant delegated User.Read and Mail.Send plus offline access. Set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET. See the [Microsoft authorization flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow) and [Graph mail API](https://learn.microsoft.com/en-us/graph/api/user-sendmail).
   - **Google** — Enable Gmail API, configure the consent screen and create a web OAuth client. Allow openid, email and gmail.send. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. See [Google web authorization](https://developers.google.com/identity/protocols/oauth2/web-server) and [Gmail sending](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send).
   - **SMTP on Docker** — Add SMTP_EMAIL, SMTP_HOST, SMTP_USER, SMTP_PASSWORD and SMTP_PORT as separate entries. Use 587 with STARTTLS or 465 with TLS. Use a dedicated app password where supported. SMTP_DEVICE_KEY pairs this one mailbox. It grants ongoing access and must stay private. Disconnecting a Mac removes its stored key. Rotate the server key to revoke all copies. SMTP delivery does not independently save a Sent folder copy.

### Docker

Run these from the folder containing compose.yaml on the always-on host.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

The database initializes from the migration on the first empty volume. Keep the volume and back it up. The HTTP port binds to loopback. Put an HTTPS reverse proxy in front of it. For example, a Caddy site can use the following configuration with your own hostname.

```
delivery.example.com {
    reverse_proxy 127.0.0.1:9488
}
```

Use a dedicated host, avoid logging authorization headers, OAuth callback query strings or bodies, restrict public access and rate limit requests. The worker checks about every ten seconds when idle. Run `docker compose down` without removing the volume to stop. Due messages wait until the service runs again.

### Supabase

Use a new project. Run from this folder with the Supabase CLI signed in. Confirm the target and migration preview before applying it.

```sh
supabase link --project-ref YOUR_PROJECT_REF
supabase db push --dry-run
supabase db push
supabase secrets set --env-file .env
supabase functions deploy delivery
```

The supplied config disables Supabase JWT checks for this function. The handler verifies device credentials, one-time OAuth state and the separate cron secret. Use a dedicated database role restricted to the delivery schema via DELIVERY_DATABASE_URL for least privilege. Without that override the function uses SUPABASE_DB_URL. Use TLS and transaction pooling with prepared statements disabled.

In the project's Vault, create **delivery_url** with the PUBLIC_URL value and **delivery_cron** with CRON_SECRET. Run [cron.sql](cron.sql) once in the SQL editor. Check the job history and confirm successful HTTP responses. Wait one minute before checking the connection. Supabase Cron invokes the worker once a minute. The Mac rejects new server schedules if the heartbeat is over three minutes old. Keep the project active and monitor usage limits. See [scheduling functions](https://supabase.com/docs/guides/functions/schedule-functions) and [function limits](https://supabase.com/docs/guides/functions/limits).

## Connect on the Mac

1. Select the desired sending account and open **Developer → Accounts → Server**. The Mac app needs its local credential encryption enabled.
2. Choose **My server** for Docker or **Supabase** for a project. Enter the server URL or Supabase project URL. Select Microsoft or Google, sign in to the exact mailbox and paste the single-use code within 15 minutes. For Docker SMTP, enter SMTP_DEVICE_KEY instead. Never paste provider passwords, OAuth secrets, database keys or Supabase service keys.
3. Click **Connect server**. A ready connection confirms pairing and a recent worker heartbeat. Verify provider submission separately with a test mailbox.
4. Choose **Send later** and a time. Click **This Mac → Use for this email**, confirm the destination and click **Schedule send**. Open Outbox beside Sent or in the folder menu to review, edit or cancel. New messages always start on this Mac.
5. To disconnect, clear any pending or unresolved remote messages first. Disconnect in Accounts. Revoke the provider grant separately if access should end entirely. If the server is offline, restore it before disconnecting. Deleting a local copy cannot cancel remote work.

## Managed service operators

Set MODE=cloud on a dedicated deployment. Configure STRIPE_SECRET and STRIPE_PRICE with a recurring price and enable Stripe Customer Portal. Start with test mode. Configure VITE_LOCAL_MAIL_CLOUD_URL at dashboard build time with the HTTPS service URL. Without it, the managed option stays unavailable. Users authorize their mail provider and pair, then choose **Subscribe → Continue to Stripe** and **Check connection** when they return. Use **Manage plan** before disconnecting. Billing is per provider mailbox. The service checks Stripe directly for an active subscription before accepting new schedules. Previously queued messages continue after a lapse. No payment details go through the app. See [Stripe Checkout](https://docs.stripe.com/api/checkout/sessions/create).

This is a preview. Before accepting customers, verify OAuth app reviews, pricing, cancellation and recovery flows, abuse controls, isolation, secret rotation, privacy terms, backups and monitoring. Test the selected host, real provider acceptance and Stripe test checkout end to end. No production URL or merchant account is included.

## Delivery and recovery

- Each request uses a unique ID. Retrying the same request returns the original waiting message. Editing replaces the old schedule atomically. The Mac never automatically falls back to local sending.
- Once the worker claims a job, cancellation is closed. Provider acceptance does not guarantee arrival. The service clears accepted and canceled message contents. It keeps idempotency records for up to 370 days. Failed or uncertain messages stay encrypted until removed. Account identifiers, email addresses, timestamps, status, subscription references and device key hashes are stored separately from encrypted content.
- If acceptance is uncertain or the worker crashes during submission, check Sent and any delivery notices before manually rescheduling. A stale send is marked uncertain after five minutes. Automatic retries after ambiguous provider responses could cause duplicate mail.
- Each request is limited to 1 MiB and 100 recipients. A mailbox can create up to 200 schedules including edits in 24 hours. This version supports text and HTML without attachments. Run a dedicated test before relying on delivery deadlines.

## Local checks

With Deno 2, run the following in this folder. Tests use in-process PostgreSQL and fake mail and billing providers. They require no live credentials.

```sh
deno check --frozen --lock=deno.lock supabase/functions/delivery/index.ts
deno test --no-lock --allow-read --allow-env delivery_test.js
```
