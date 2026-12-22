# Security

How lume-app keeps data and accounts safe, in one place: what guards each kind of request, where every secret lives, what's reachable without signing in, and the known gaps. Check a new feature against [When adding something](#when-adding-something).

## How access works

- **The database.** Only server code reaches Postgres, through Hyperdrive. Row-level security is on for every table with no policies, and Supabase's Data API is off, so nothing else can read the tables. A test fails if a table lacks row-level security or gains a policy.
- **Who's asking.** Middleware verifies the Supabase session on every request. Route middleware then gates each area, such as the members' app and the admin pages.
- **Each object.** Loaders and actions check the viewer may see or change the specific row, not just the area.
- **Other sites' forms.** The session cookie is `SameSite=Lax`, so a form another site posts here arrives signed out.
- **What browsers may do.** Every response carries security headers, including a CSP that runs only the app's own scripts, plus Turnstile's.
- **Bots and floods.** Sign-in, sign-up, join and Contact need a Turnstile token, which must have been earned on the hostname the form was posted to, and are rate-limited per network ([`config-cloudflare.md`](config-cloudflare.md) → Bot check).
- **Uploads.** Uploads are checked by their bytes, not their names, and `/media/<key>` serves a file only to whoever may see it.
- **Sign-in links.** They're single-use and expire in an hour; the token is spent only by a form the opened page submits, so email scanners can't use it up ([`config-supabase.md`](config-supabase.md) → Sign-in email).

## Secrets

The repository is public: no secret goes in it. `cloudflare.config.ts` names each secret with `bindings.secret()` and holds only public values.

| Secret | Lives in | Reaches | Replacing it |
|---|---|---|---|
| Database password | Supabase, Hyperdrive's `lume-db` configuration, and `SUPABASE_DB_URL` in GitHub's `production` environment | All data, past row-level security | Reset it in Supabase's database settings, enter it in the Cloudflare dashboard under Hyperdrive → `lume-db` → Settings, which keeps it out of shell history, then update `SUPABASE_DB_URL` ([`config-supabase.md`](config-supabase.md) → Changing the database password). |
| Cloudflare API token for deploys | `CLOUDFLARE_API_TOKEN` in GitHub's `production` environment | Deploying and changing the account's Workers, so running code with the Worker's secrets; routing any of the account's domains to a Worker; the account's KV and R2 storage; reading Workers logs and Hyperdrive settings | Create a new token, update the secret, then delete the old token ([`config-cloudflare.md`](config-cloudflare.md) → Deploy token). |
| Postmark SMTP token (Access Key and Secret Key) | Supabase, Authentication → Emails → SMTP Settings | Sending email through Postmark's Default Transactional Stream, from any lumenetwork.org address, passing SPF and DKIM. A leak lets someone send convincing phishing as Lume. | In Postmark, generate a new SMTP token on the stream, put it in Supabase's SMTP Settings, then delete the old token ([`config-postmark.md`](config-postmark.md)). |
| `TURNSTILE_SECRET_KEY` | Worker secrets (`.dev.vars` locally) | Cloudflare Turnstile `siteverify` | Rotate in Cloudflare Turnstile widget settings and update Worker secret |
| `POSTMARK_SERVER_TOKEN` | Worker secrets (`.dev.vars` locally) | Postmark `/email` and `/email/batch` | Regenerate token in Postmark server API Tokens and update Worker secret |
| `POSTMARK_WEBHOOK_AUTH` | Worker secrets (`.dev.vars` locally) | Basic Auth check on `/webhooks/postmark/suppressions` | Update Basic credentials in Postmark webhook URL and Worker secret |

Add a row for each secret as it's created.

## Accounts

The services sit in Lume Network's GitHub organization, `lumenetwork`, its Cloudflare account, **Lume Network** ([`config-cloudflare.md`](config-cloudflare.md)), its Supabase organization, **Lume Network** ([`config-supabase.md`](config-supabase.md)), and its Postmark account, owned by admin@lumenetwork.org ([`config-postmark.md`](config-postmark.md)). A service that supports multi-member accounts sits under members' own logins; one that doesn't belongs to admin@lumenetwork.org.

## Reachable without signing in

- The public website (`/`, `/about`, `/board-members`, `/apply-to-join`, `/contact`), sign-in/onboarding entry points (`/sign-in`, `/claim`, `/join`, `/sign-up`, `/auth/callback`, `/unrecognized-email`), authenticated webhook endpoints (`/webhooks/postmark/suppressions`), and `/version`, which returns only the live build's timestamp.
- `user_archive` rows (emails and legacy contact data) and `archived_gathering_registrations` (who registered for which Gathering, including people who were never members) stay strictly server-only until a verified member claims their matching record. The import leaves out the old site's street addresses, password hashes, session tokens and PayPal details, and registrations' health, dietary, address and payment answers. `/sign-up` does say, by choice, whether an email it's given is in the archive, so a returning member learns before verifying that their old email is the one to use.
- Live ICS calendar feeds (`/calendar.ics?token=…`, `/calendar/my/<token>.ics`), which calendar apps poll without a session. The token is the credential: 15 random bytes (120 bits, 20 characters) in `member_calendar_tokens`, stored as is so the calendar can always show the member their links, replaced when the member resets them, and refused once the member is deactivated. It isn't hashed because it guards nothing the database doesn't already hold: anyone who can read the token can read the events. Feeds never include meeting links.
- Event meeting links (`events.meeting_url`) reach only an event's hosts, Admins and members who RSVP'd, and nobody once it's cancelled (`canSeeMeetingUrl` in `app/lib/events.ts`); calendar views and feeds never select the column.
- Old versions of the app aren't reachable. Cloudflare keeps at least the 100 most recent, and its Version URLs would serve each one publicly on the live database, photos and email, so a fixed security bug would stay usable there. `previewUrls: false` in `cloudflare.config.ts` turns those URLs off; rolling back still works.

## Dependencies

Every way a dependency version changes keeps a 3-day quarantine on new releases, since compromised releases are usually pulled within that time. The critical fast lane is the one exception.

- **`.npmrc`** skips versions published in the last 3 days (`min-release-age=3`), and fails an install when a dependency's install scripts aren't listed in `package.json` `allowScripts`.
- **Dependabot version updates** (`.github/dependabot.yml`) propose bumps weekly, once a release is 3 days old (`cooldown`).
- **Dependabot security updates are off,** since `cooldown` doesn't apply to them. Dependabot alerts stay on ([`config-github.md`](config-github.md) → Security).
- **The critical fast lane** is a Dependabot rule that opens a fix PR straight away for a critical alert in a runtime dependency ([`config-github.md`](config-github.md) → Critical fast lane). Dependabot runs npm with `--min-release-age=0` for security updates, so `.npmrc` doesn't hold the fix back.
- **The weekly `npm audit fix` PR** (`.github/workflows/npm-audit-fix.yml`, Tuesdays) fixes advisories whose fix is in range of the parent package, through `.npmrc`. It opens only when it clears an advisory. Approve its CI with **Approve workflows to run**, and check its version table for downgrades.
- **Advisories left over** need a major bump or an upstream release. `npm ls <package> --omit=dev` shows whether one reaches the deployed Worker; if it's empty, the advisory affects only local development, tests and builds.

## Known gaps

- **No database backups.** The Supabase Free plan has none, and real member data is in it ([`config-supabase.md`](config-supabase.md) → Free plan limits).
- **No alerts.** Errors and failed email sends are logged to Workers Logs for 7 days, but nothing tells anyone ([`config-cloudflare.md`](config-cloudflare.md) → Logs).
- **Personal data kept indefinitely.** Expired sign-up drafts (`application_drafts`), Contact form messages (`contact_submissions`) and sign-in and claim attempts (`auth_events`, with emails) are never deleted. An `auth_events` row also outlives the deleted account it names.
- **Changes aren't audited.** Members' writes set `app.actor` (`app/lib/db.server.ts`), but nothing records it; only role changes are logged, in `role_audit_log`, and sign-in and claim attempts, in `auth_events`.
- **Unused uploads stay in R2.** A replaced or never-saved photo keeps its file and `media_objects` row.
- **Imported legacy text is untrusted.** Old forum posts and bios keep their original HTML in `raw_html`; render them escaped, or sanitized, never as raw HTML.
- **workers.dev is public.** Anyone can reach the app at https://lume-app.lumenetwork.workers.dev, by choice, as well as at lumenetwork.org; it's kept out of search engines.

## When adding something

- **A table** has row-level security on and no policies; the backstop test catches a miss.
- **A route** checks the specific object in its loader or action, not just the area it's in.
- **A secret** goes in Worker secrets or the platform that uses it, and gets a row in [Secrets](#secrets).
- **A webhook** authenticates every call, and handles the same event arriving twice.
- **User-written content** goes through an allowlist cleaner, never raw HTML.
- **An upload kind** checks type by first bytes and is served with the app's own content type.
- **Anything from another site**, such as a script, an embedded frame, a font, or a form post that leaves the app, gets its address added to the CSP, or the browser blocks it.
- **A third-party grant** asks for the narrowest scope that works, and its config doc names the account that holds it.
