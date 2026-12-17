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

The database password is in James's password manager and in Hyperdrive's `lume-db` configuration ([`config-cloudflare.md`](config-cloudflare.md)). It will also go into a GitHub secret for CI's migrations; [`strategy-security.md`](strategy-security.md) → Secrets lists where it lives.

## Connection pooling

The session pooler's pool size is 30, set on the Database Settings page under **Connection pooling configuration**. Each client of the session pooler holds one of its connections for as long as it stays connected, and the pooler refuses clients past the pool size.

The pooler's clients are Hyperdrive, which may open 20 connections and briefly more, plus migrations and any scripts. Keep the pool size about 10 above Hyperdrive's limit, and change the two together. The rest of the Nano compute's 60 connections serve Supabase's own Auth, Storage and Realtime.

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
