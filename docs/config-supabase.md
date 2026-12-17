# Supabase

The hosted Supabase project behind lume-app's database and sign-in. limicon-app's `docs/config-supabase.md` covers the settings lume-app will add as it's built, such as sign-in URLs ([`reference-limiconapp.md`](reference-limiconapp.md)).

## Where things live

| Piece | Value | Notes |
|---|---|---|
| Organization | **Lume Network** | Owned by James's own Supabase login. |
| Members | Naryan, as Developer | |
| Project | `lume-app` (`qeqgrbrmwoumfsxzemjw`), `us-east-1` | Free plan, Nano compute. The Worker will be placed in `aws:us-east-1`, next to it. |
| Data API | Off | Only server code reaches the tables, through Hyperdrive ([`strategy-security.md`](strategy-security.md) → How access works). |
| Automatic row-level security | On, through the event trigger `ensure_rls` | Supabase's documented trigger ([Event Triggers](https://supabase.com/docs/guides/database/postgres/event-triggers)), run in the SQL Editor. It enables RLS on each new table in `public`; tables in other schemas, and possibly tables an extension creates, need it by hand. The repo's first migration should create the same trigger, so local Supabase matches. |

The database password is in James's password manager and in Hyperdrive's `lume-db` configuration ([`config-cloudflare.md`](config-cloudflare.md)). It also goes into `SUPABASE_DB_URL`, the secret CI migrates with ([Changing the database password](#changing-the-database-password)); [`strategy-security.md`](strategy-security.md) → Secrets lists where it lives.

## Changing the hosted database

Migrations in `supabase/migrations/` reach the hosted database through CI's deploy job, with `supabase db push` ([`process-deploy.md`](process-deploy.md)). Once a migration is applied there, it's fixed: change the schema with a new migration, never by editing an applied one.

To apply migrations by hand, in your own PowerShell terminal from the repo folder, one command at a time:

1. `$env:SUPABASE_DB_URL = Read-Host 'Session pooler URL'`, then paste the session pooler connection string from the dashboard's **Connect** panel with the password filled in. `Read-Host` keeps it out of PowerShell's history.
2. `npx supabase db push --remote=$env:SUPABASE_DB_URL --dry-run` lists the migrations it would apply, and applies nothing.
3. `npx supabase db push --remote=$env:SUPABASE_DB_URL` applies them, after asking.
4. `Remove-Item Env:SUPABASE_DB_URL`.

## Changing the database password

The password lives in the Hyperdrive configuration and in `SUPABASE_DB_URL`, a secret in GitHub's `production` environment ([`config-github.md`](config-github.md) → Environments). That secret is the session pooler connection string from the dashboard's **Connect** panel, with the password filled in; GitHub's runners can't reach the IPv6-only direct connection. A password with only letters and numbers avoids quoting and URL-encoding problems.

After resetting the password in Supabase's database settings, enter it in the Cloudflare dashboard under Hyperdrive → `lume-db` → Settings, then update the secret.

## Connection pooling

The session pooler's pool size is 30, set on the Database Settings page under **Connection pooling configuration**. Each client of the session pooler holds one of its connections for as long as it stays connected, and the pooler refuses clients past the pool size.

The pooler's clients are Hyperdrive, which may open 20 connections and briefly more, plus migrations and any scripts. Keep the pool size about 10 above Hyperdrive's limit, and change the two together. The rest of the Nano compute's 60 connections serve Supabase's own Auth, Storage and Realtime.

## Sign-in email

The sign-in email's link goes to `/auth/callback` with a one-time token hash, and also gives the 6-digit code ([`supabase/templates/sign-in.html`](../supabase/templates/sign-in.html)). The link works in any browser: the server verifies the token with `verifyOtp`, where Supabase's default link relies on a cookie in the browser that asked for it. Opening the link shows a "Signing you in…" page that submits itself; only that submission uses the token, so email scanners that check links, such as Microsoft Defender Safe Links, can't spend it before the member clicks ([`app/routes/auth/auth-callback.tsx`](../app/routes/auth/auth-callback.tsx)). An invite in progress travels in the link, so it's redeemed in whichever browser opens it.

Whoever holds an unused link or code can sign in with it, as with any emailed sign-in; it expires after an hour or one use.

The code is 6 digits: the sign-in form and `startSignInOrOtp` accept exactly 6. The hosted project's **Email OTP Length** (Authentication → Sign In / Providers → Email) is set to 6 to match, as is `otp_length` in `supabase/config.toml`; the hosted project came set to 8. Change all three together.

`supabase/config.toml` sets the template for local Supabase. The hosted project has the same under Authentication → Emails → Templates, in both **Magic Link** and **Confirm signup**, with the subject "Lume Network sign-in": after editing `sign-in.html`, paste it into both. Its URL configuration (Authentication → URL Configuration) admits the callback's query string, with redirect URLs `https://lume-app.lumenetwork.workers.dev/auth/callback**`, `https://lumenetwork.org/auth/callback**` and `https://www.lumenetwork.org/auth/callback**`. Its Site URL, which Supabase falls back to when a link's destination isn't allowed, is `https://lume-app.lumenetwork.workers.dev` until lumenetwork.org moves to the Worker.

## Data API

The Data API is off, but PostgREST still runs, and logs `schema "pg_pgrst_no_exposed_schemas" does not exist` for its missing placeholder schema. The hosted database points it at an empty schema instead, set in the SQL Editor ([Supabase's guide](https://supabase.com/docs/guides/troubleshooting/schema-pg_pgrst_no_exposed_schemas-does-not-exist)):

```sql
create schema pgrst_no_exposed_schemas;
alter role authenticator set pgrst.db_schemas = 'pgrst_no_exposed_schemas';
notify pgrst;
```

This role setting overrides the dashboard and is invisible to migrations. Undo it before turning the Data API back on:

```sql
alter role authenticator reset pgrst.db_schemas;
notify pgrst;
```

## Free plan limits

- **Pausing.** Supabase pauses a Free project after about a week of little database activity.
- **No automatic backups.** Before real member data goes in, move to Pro (daily backups kept 7 days) or run scheduled `pg_dump` backups.
- **Sign-in email.** The built-in sender reaches only members of the Supabase organization, about two emails an hour. Members' sign-in email goes through Postmark as Supabase's SMTP sender, from `admin@lumenetwork.org` (Authentication → Emails → SMTP Settings; [`config-postmark.md`](config-postmark.md)). The email rate limit, under Authentication → Rate Limits, is 150 an hour.
