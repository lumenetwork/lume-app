# Supabase

The hosted Supabase project behind lume-app's database and sign-in. limicon-app's `docs/config-supabase.md` covers the settings lume-app will add as it's built, such as sign-in URLs, connection pooling and sign-in email ([`reference-limiconapp.md`](reference-limiconapp.md)).

## Where things live

| Piece | Value | Notes |
|---|---|---|
| Organization | **Lume Network** | Owned by James's own Supabase login. |
| Members | Naryan, as Developer | |
| Project | `lume-app` (`qeqgrbrmwoumfsxzemjw`), `us-east-1` | Free plan, Nano compute. The Worker will be placed in `aws:us-east-1`, next to it. |
| Data API | Off | Only server code reaches the tables, through Hyperdrive ([`strategy-security.md`](strategy-security.md) → How access works). |
| Automatic row-level security | On, through the event trigger `ensure_rls` | Supabase's documented trigger ([Event Triggers](https://supabase.com/docs/guides/database/postgres/event-triggers)), run in the SQL Editor. It enables RLS on each new table in `public`; tables in other schemas, and possibly tables an extension creates, need it by hand. The repo's first migration should create the same trigger, so local Supabase matches. |

The database password is in James's password manager. It will also go into Hyperdrive's configuration and a GitHub secret for CI's migrations; [`strategy-security.md`](strategy-security.md) → Secrets lists both once they exist.

## Free plan limits

- **Pausing.** Supabase pauses a Free project after about a week of little database activity.
- **No automatic backups.** Before real member data goes in, move to Pro (daily backups kept 7 days) or run scheduled `pg_dump` backups.
- **Sign-in email.** The built-in sender reaches only members of the Supabase organization, about two emails an hour. Members' sign-in needs an email service as Supabase's SMTP sender.
