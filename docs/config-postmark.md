# Postmark

Postmark sends members' sign-in email, as Supabase Auth's SMTP sender ([`config-supabase.md`](config-supabase.md)), and the app's own email through its API. The email comes from **Lume Network** `<admin@lumenetwork.org>`, the address the community already knows, so members' replies reach the admin inbox.

Supabase logs in to `smtp.postmarkapp.com` on port 587 with an SMTP token for the server's Default Transactional Stream: its Access Key as the username, its Secret Key as the password. The token can only send through that stream. Postmark shows the Secret Key once; a lost one means generating a new token and updating Supabase.

## Message streams

The app names streams by their IDs ([`app/lib/email-choices.ts`](../app/lib/email-choices.ts)), and `email_suppressions` stores them. A stream's ID is set when it's created and can't be changed, so a new stream's ID must match the code.

| Stream ID | Name in Postmark | Type | Carries |
|---|---|---|---|
| `outbound` | supabase-outbound-stream | Default transactional | Sign-in email from Supabase, and the app's account email: application replies, event changes and cancellations (each with a calendar invitation attached), the Contact form |
| `notifications-stream` | notifications-stream | Transactional | Activity email members can turn off: RSVP confirmations with their calendar invitation, mentions, replies, desires turning into events |
| `broadcast` | broadcast-stream | Default broadcast | Newsletters and Circle updates |

Open tracking is on and link tracking is off, in the server's settings, so they apply to every stream; the app doesn't set either per message. Postmark tracks opens with an invisible image, so only HTML email is tracked: the sign-in email and RSVP confirmations, not the app's other email, which is plain text. With link tracking off, links in email go straight to their destination rather than through Postmark.

Notifications have their own stream because they're the email members are likeliest to mark as spam, and a spam complaint can't be lifted through Postmark's API. Postmark's Suppressions API is organised by stream, so a complaint there should leave that member's sign-in email alone, but its docs don't say so outright.

The app sends through the API with the server's Server API token, which reaches every stream on the server:

- **`POSTMARK_SERVER_TOKEN`**, a Worker secret. Without it, a deployed Worker fails every send; only local development and tests record email in an in-memory outbox instead.
- **`POSTMARK_WEBHOOK_AUTH`**, a Worker secret: the `username:password` the suppression webhook must send.
- **The SubscriptionChange webhook,** on each of the three streams, pointing at `https://lumenetwork.org/webhooks/postmark/suppressions` with Postmark's basic auth fields set to that username and password; the secret is the two joined by a colon. Postmark tests the URL when a webhook is saved, so changing the URL needs a deploy that already serves it. A suppression on `notifications-stream` or `broadcast` turns off the member's matching email choices.

## Account

| Piece | Value | Notes |
|---|---|---|
| Account | Owned by admin@lumenetwork.org | |
| Plan | Basic, $15 a month | 10,000 emails a month, then $1.80 per 1,000 more, billed at the end of the month. Unused emails don't roll over. |
| Sending domain | `lumenetwork.org`, verified | Postmark's DKIM key and `pm-bounces` Return-Path record are in [`config-dns.md`](config-dns.md), so its mail passes SPF and DKIM as lumenetwork.org. |

## Basic plan limits

- Up to 4 users, 5 servers and 5 sending domains.
- Message history is kept 45 days, with no option to keep it longer.
- No inbound email processing and no dedicated IPs; those need Pro or higher.
