# Postmark

Postmark sends members' sign-in email, as Supabase Auth's SMTP sender ([`config-supabase.md`](config-supabase.md)). The email comes from **Lume Network** `<admin@lumenetwork.org>`, the address the community already knows, so members' replies reach the admin inbox.

Supabase logs in to `smtp.postmarkapp.com` on port 587 with an SMTP token for the server's Default Transactional Stream: its Access Key as the username, its Secret Key as the password. The token can only send through that stream. Postmark shows the Secret Key once; a lost one means generating a new token and updating Supabase.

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
