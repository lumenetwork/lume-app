# Security

How lume-app keeps data and accounts safe, in one place: what guards each kind of request, where every secret lives, what's reachable without signing in, and the known gaps. Check a new feature against [When adding something](#when-adding-something).

Status: foundation security, Postmark webhook auth, and `M2` identity/access plumbing are in code—`ensure_rls` + `rls-backstop.test.ts`, `servicesMiddleware` (CSP nonces + security headers + `@supabase/ssr` session verification), `requireActiveMember`/`requireOnboardedMember`/`requireAdmin`, `HttpOnly` `SameSite=Lax` invite cookies, `user_archive` isolation, Turnstile verification, and `/media/:key` magic-byte & scope checks.

## How access works

- **The database.** Only server code reaches Postgres, through Hyperdrive. Row-level security is on for every table with no policies, and Supabase's Data API is off, so nothing else can read the tables. A test fails if a table lacks row-level security or gains a policy.
- **Who's asking.** Middleware verifies the Supabase session on every request. Route middleware then gates each area, such as the members' app and the admin pages.
- **Each object.** Loaders and actions check the viewer may see or change the specific row, not just the area.
- **Other sites' forms.** The session cookie is `SameSite=Lax`, so a form another site posts here arrives signed out.
- **What browsers may do.** Every response carries security headers, including a CSP that runs only the app's own scripts.

## Secrets

The repository is public: no secret goes in it, or in `wrangler.jsonc` `vars`.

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

- The public website (`/`, `/about`, `/board-members`, `/apply-to-join`, `/contact`), sign-in/onboarding entry points (`/sign-in`, `/claim`, `/join`, `/sign-up`, `/auth/callback`), and authenticated webhook endpoints (`/webhooks/postmark/suppressions`).
- `user_archive` rows (emails and legacy contact data) stay strictly server-only until a verified member claims their matching record.
- Live ICS calendar feeds (`/calendar.ics?token=…`, `/calendar/my/<token>.ics`), which calendar apps poll without a session. The token is the credential: 32 random bytes, stored only as a SHA-256 hash in `member_calendar_tokens`, replaced when the member makes new links, and refused once the member is deactivated. Feeds never include meeting links.
- Event meeting links (`events.meeting_url`) reach only an event's hosts, Admins and members who RSVP'd, and nobody once it's cancelled (`canSeeMeetingUrl` in `app/lib/events.ts`); calendar views and feeds never select the column.

## Dependencies

Every way a dependency version changes keeps a 3-day quarantine on new releases, since compromised releases are usually pulled within that time. The critical fast lane is the one exception.

- **`.npmrc`** skips versions published in the last 3 days (`min-release-age=3`), and fails an install when a dependency's install scripts aren't listed in `package.json` `allowScripts`.
- **Dependabot version updates** (`.github/dependabot.yml`) propose bumps weekly, once a release is 3 days old (`cooldown`).
- **Dependabot security updates are off,** since `cooldown` doesn't apply to them. Dependabot alerts stay on ([`config-github.md`](config-github.md) → Security).
- **The critical fast lane** is a Dependabot rule that opens a fix PR straight away for a critical alert in a runtime dependency ([`config-github.md`](config-github.md) → Critical fast lane). Dependabot runs npm with `--min-release-age=0` for security updates, so `.npmrc` doesn't hold the fix back.
- **The weekly `npm audit fix` PR** (`.github/workflows/npm-audit-fix.yml`, Tuesdays) fixes advisories whose fix is in range of the parent package, through `.npmrc`. It opens only when it clears an advisory. Approve its CI with **Approve workflows to run**, and check its version table for downgrades.
- **Advisories left over** need a major bump or an upstream release. `npm ls <package> --omit=dev` shows whether one reaches the deployed Worker; if it's empty, the advisory affects only local development, tests and builds.

## Known gaps

None recorded yet.

## When adding something

- **A table** has row-level security on and no policies; the backstop test catches a miss.
- **A route** checks the specific object in its loader or action, not just the area it's in.
- **A secret** goes in Worker secrets or the platform that uses it, and gets a row in [Secrets](#secrets).
- **A webhook** authenticates every call, and handles the same event arriving twice.
- **User-written content** goes through an allowlist cleaner, never raw HTML.
- **An upload kind** checks type by first bytes and is served with the app's own content type.
- **Anything from another site**, such as a script, an embedded frame, a font, or a form post that leaves the app, gets its address added to the CSP, or the browser blocks it.
- **A third-party grant** asks for the narrowest scope that works, and its config doc names the account that holds it.
