# devjournal - the lume-app team development journal

This journal keeps humans, and secondarily agents, up to date on significant code changes and architectural decisions.

Each entry: **Date** | **Author** | **Title**, followed by at most 360 characters of description, usually one sentence. Author is the person, plus `(with <agent>)` when an agent helped. Most recent first. When a rebase conflicts here, keep both entries, in date order, with their original dates.

---

## 2026-12-23 | James (with Opus 5.6) | Shared building blocks for forms, routes and tests

Start a loader or action with `signedIn(context)`, read forms with `~/lib/form-fields`, and draw fields and messages from `~/components/form-fields` and `messages`. `auth.server.ts`, `survey.ts` and `directory.server.ts` are split up by what each part does. Tests get members from `~/lib/test-db`, and call a route's action with `~/lib/test-services`.

## 2026-12-21 | James (with Opus 5.6) | Only `npm run build:hosted` builds for the live site

`npm run build` now makes a local build with your `.dev.vars` settings. The live settings are only in `npm run build:hosted`, which `npm run deploy` and CI use. The e2e suite refuses to run against anything but lume-app's local Supabase, CI's deploys overwrite dashboard changes, and `npm run secret:put NAME` saves a Worker secret.

## 2026-12-21 | James (with Opus 5.6) | Local ports move to 23800–23899

The dev server is now http://localhost:23800, e2e and preview 23801, and Supabase 23880–23889 (Mailpit 23884). After pulling, run `npm run db:stop`, then `npm run db:start`, and change the port in your `.dev.vars` `SUPABASE_URL` to 23881. The old ports clashed with limicon-app's and with temporary connections.

## 2026-12-21 | James (with Opus 5.6) | The `cf` CLI replaces Wrangler

`cloudflare.config.ts` replaces `wrangler.jsonc`. After pulling, run `npm install`, and copy `.wrangler/state` to `.cloudflare/state` to keep local uploads. Declare each new public setting there with `setting(...)`: `.dev.vars` can't override a plain text one, so your local app would use the live site's value (`config-cloudflare.md` → Settings and modes).

## 2026-12-19 | James (with Opus 5.5) | RSVPs send a confirmation with a calendar invitation

RSVPing emails the member the event's details and an iCalendar invitation from admin@lumenetwork.org (`app/lib/event-emails.ts`), unless they turn off the new `rsvp_confirmation` email choice. Change and cancellation emails attach an updated or cancelling invitation with the same UID, so calendars that accepted it follow the event.

## 2026-12-19 | James (with Opus 5.5) | Profiles record when the member first joined

`profiles.joined_at` is set when someone becomes a member: an invite redeemed, an application approved, or an archive claim, which takes the archive's join date (the earlier one wins). It's null for a returning member whose archive has no date. Read it there, not from `user_archive`.

## 2026-12-19 | James (with Opus 5.5) | Network updates are posted in code

`/network-updates` lists dated video posts, newest first, and the dashboard's Updates panel shows the latest. To post one, add an entry at the top of `app/lib/network-updates.ts` and deploy. The page has no navigation link.

## 2026-12-19 | James (with Opus 5.5) | Members' app boxes are lavender panels with 5px corners

`surface-alt` is now a pale lavender. Put a page's sections, forms and lists in `.panel` (surface-alt with 5px corners) rather than `bg-surface-alt`; cards, notices, fields and calendar events take the same `rounded-box` corners.

## 2026-12-19 | James (with Opus 5.5) | The app now serves lumenetwork.org

`lumenetwork.org` and `www` are Custom Domains of `lume-app`, set in the dashboard, so keep `routes` out of `wrangler.jsonc`. Supabase's Site URL and Postmark's webhooks use lumenetwork.org; workers.dev still serves the app. The old WordPress site stays reachable by IP until its hosting ends (`config-dns.md`).

## 2026-12-19 | James (with Opus 5.5) | The old site's addresses redirect

The Worker sends `www` to the bare domain and old WordPress addresses to their replacements (`app/lib/redirects.ts`), ahead of the app's routes. `/calls`, `/forums`, `/topic` and the other old sections redirect to `/dashboard` for now: a route there won't be reached until its entry is removed.

## 2026-12-19 | James (with Opus 5.5) | Calendar feed links are always shown

`member_calendar_tokens.token` holds the feed token itself, made when a member first opens the calendar, so the subscribe panel always shows both links; "Reset links" replaces it. The hashed tokens were dropped, so links made before this stopped working.

## 2026-12-18 | James (with Opus 5.5) | The Desire Wall is now the Desire Map

Members see "Desire Map" everywhere the Desire Wall was named. The code keeps its names: `/desires`, `desire-wall.ts`, the `desires` tables and `DES-*` requirements.

## 2026-12-18 | James (with Opus 5.5) | Month flips are instant; the members layout skips query-only reloads

The Monthly view loads its neighbouring months in the background (`clientLoader` in `calendar.tsx`), each used once within a minute. The members layout's loader no longer reruns when only the query string changes without a form post, so don't put anything there that depends on a page's query.

## 2026-12-18 | James (with Opus 5.5) | The calendar drops its 3 Day view and Cross-posted filter

`/calendar` has List and Monthly views, and a separate All events / My Schedule selector. Cross-posted events keep their badge. The ICS feeds keep more history, since calendar apps delete events that leave a feed: My Schedule has no start date, all events go back a year. The subscribe panel adds Google and Outlook.com buttons.

## 2026-12-18 | James (with Opus 5.5) | Admins see sign-in activity at /admin/sign-ins

The admin dashboard links to `/admin/sign-ins`, which lists `auth_events` newest first, 50 a page, in the Admin's time zone, filtered by part of an email and to failures only. Start there when someone can't sign in: a failure's detail is Supabase's error code, such as `otp_expired` or `over_email_send_rate_limit`.

## 2026-12-18 | James (with Opus 5.5) | A returning member's Join-page text prefills their welcome steps

`/sign-up` keeps its form in `application_drafts` even for an archive email. The welcome steps prefill from it (`getSignUpDraft`), and saving the introduction deletes it. It never reaches the profile unreviewed, since the form takes any email. An active member's draft is never filed as an application.

## 2026-12-18 | James (with Opus 5.5) | Open tabs survive deploys, as in limicon-app

Each build is stamped with its time, and `/version` returns the live one. A stale tab loads its next page whole and shows a Reload banner; a tap whose page code a deploy removed goes on to its page. Before changing what a loader returns or an action accepts, read `strategy-deployment.md`.

## 2026-12-17 | James (with Opus 5.5) | Signing in claims archive records; /claim only counts clicks

A sign-in whose email matches an archive record claims it, then opens the welcome steps prefilled. `/claim` records each click in `auth_events` and opens `/sign-in`. An email matching no one lands on `/unrecognized-email`, offering another email or an application. The dashboard links a claimed member's `/my-activity-history`.

## 2026-12-17 | James (with Opus 5.5) | Sign-in and claim attempts are kept in auth_events

Each sign-in email sent or refused, each link, code or Google sign-in verified or failed, and each claim, with email, outcome and Supabase's error code, goes in `auth_events`. Record new sign-in paths with `services.recordAuthEvent`. Nothing deletes old rows yet.

## 2026-12-17 | James (with Opus 5.5) | Any Admin can grant or remove Admin

`/admin/dashboard` lists the Admins and grants Admin to any active member. Any Admin can now remove it from any other, with a reason in `role_audit_log`; only the last active Admin is protected (`checkRoleChange`, PRD Admin row). Before, Admins could remove it only from themselves.

## 2026-12-17 | James (with Opus 5.5) | Admins approve applications at /admin/applications

The header's Admin tag links to `/admin/dashboard`. `/admin/applications` approves or declines sign-up applications: approving activates the member as `admin_approved` with a complimentary year and emails them to sign in; declining keeps them pending and `/pending` says so. Admin pages 404 for non-admins.

## 2026-12-17 | James (with Opus 5.5) | Live on workers.dev: a push to main migrates and deploys

`M0`–`M7` are live at https://lume-app.lumenetwork.workers.dev. Commits go straight to `main` for now; once CI passes, each push applies new migrations, which are then fixed, and deploys (`process-deploy.md`). Errors and failed sends land in Workers Logs with their causes. No backups yet.

## 2026-12-17 | James (with Opus 5.5) | Sign-in links work in any browser and survive link scanners

As in is-app, the sign-in email links to `/auth/callback` with a token hash verified by `verifyOtp`, behind a self-submitting page that email scanners don't trigger. Invites ride in the link. The hosted project has the same template and wildcard redirect URLs; after editing `sign-in.html`, paste it there too (`config-supabase.md` → Sign-in email).

## 2026-12-17 | James (with Opus 5.5) | Sample data for local development

`npm run db:seed` fills local Supabase with an Admin (`ada@example.org`), members, a pending applicant, an unclaimed archive record, an invite, desires and events. It refuses any database but this computer's and can run again safely. README → Running the whole app locally.

## 2026-12-17 | James (with Opus 5.5) | Deleting an account keeps what others share

Deleting a member's sign-in account sets their events' host, desires' author, sent invites and role audit entries to null, so others' RSVPs, votes, comments and history survive. Photo keys must name a `media_objects` row. `supabase/tests/account-deletion.test.ts` checks both; run `npm run db:reset` locally.

## 2026-12-16 | James (with Opus 5.5) | Postmark streams: outbound, notifications-stream, broadcast

Code names Postmark streams by their IDs. Sign-in and account email share `outbound`; activity email has its own `notifications-stream`, so spam complaints there can't block sign-in; newsletters use `broadcast`. A deployed Worker without `POSTMARK_SERVER_TOKEN` fails sends instead of pretending (`config-postmark.md`).

## 2026-12-16 | James (with Opus 5.5) | The design system styles only the members' app

The public website, with its sign-in and onboarding pages, keeps lumenetwork.org's look and content until it's redesigned. The design system applies inside the members' layout's `design-system` class, which swaps in its type and components; outside it, `.btn`, `.field` and the headings are lumenetwork.org's (`strategy-design-system.md`).

## 2026-12-16 | James (with Opus 5.5) | Postmark sends sign-in email

Members' sign-in email will go through Postmark, as Supabase Auth's SMTP sender, on its Basic plan ($15 a month for 10,000 emails). lumenetwork.org is verified in Postmark, so the mail passes SPF and DKIM as lumenetwork.org (`docs/config-postmark.md`).

## 2026-12-16 | Naryan (with Opus 5.5) | Members' app on the Lume design system

The members' app uses the design system's tokens and components: the official logo, sentence-case navigation, square panels on `surface-alt`, no shadows, pill buttons and tags, and "Error:" messages in ink (`.field-error`, `.form-error`). Sticky-note yellow, blue and purple use brand colours.

## 2026-12-16 | Naryan (with Opus 5.5) | Calendar, member-hosted events and live ICS feeds

`M7` adds `/calendar` (List, 3 Day, Monthly in the viewer's zone; Cross-posted filter; My Schedule), member-hosted `/events/new`, RSVPs that unlock meeting links, change/cancel emails on `outbound`, and tokenized ICS feeds without meeting links. Events grown from desires mark them scheduled and email supporters.

## 2026-12-16 | Naryan (with Opus 5.5) | Spatial Desire Wall

`M6` adds `/desires`: a pan/zoom sticky-note canvas where notes grow with +1s, authors drag their own notes, any member draws arrows between related notes and comments in a side drawer, and "Schedule a Salon" opens `/events/new?desires=…`. `<DesireWallCanvas />` is reusable for Whiteboard Mode.

## 2026-12-16 | Naryan (with Gemini) | Member directory, force-directed network map and peer matching

`M5` adds `/directory` (active members, Organization toggle, region aliases, deterministic inquiry/collaboration matching) and `/network` (`d3-force` + Louvain SVG map, 1–4 connection logging, muted Alumni archive layer without emails/addresses, and optional Organization layer).

## 2026-12-16 | Naryan (with Gemini) | Member profiles, private compliance address and Admin survey builder

`M4` adds `private_member_addresses`, `organizations`, `profile_organizations`, `survey_questions`, `survey_options`, and `profile_answers`, R2 avatar cropping via `/upload/photo`, `/settings/profile` (with inline Admin Survey Builder and option-rename remapping), and tabbed `/members/:profileId`.

## 2026-12-15 | Naryan (with Gemini) | Legacy SQL and SumApp migration schemas, parsers and dry-run CLIs

`M3` adds `connections`, `legacy_forum_*`, `legacy_events`, `legacy_resources`, and `legacy_survey_attributes`, pure SQL/CSV parsers, SSRF-safe deterministic R2 avatar re-hosting, `--dry-run`-default CLIs, and automatic ownership transfer on `/claim`.

## 2026-12-15 | Naryan (with Gemini) | Sign-in, legacy account claiming, invites, roles and onboarding

`M2` adds `profiles`, `user_archive`, `invites`, `applications`, `user_roles`, `role_audit_log`, and `membership_periods`. Returning members claim via email match at `/claim`, invited peers auto-activate at `/join`, cold applicants queue at `/sign-up` (zero PayPal/password UI), and active members get a 1-year complimentary relaunch term.

## 2026-12-15 | Naryan (with Gemini) | Postmark email streams, suppression webhook and Contact form

`M1` adds `postmark.server.ts` (explicit `MessageStream` per send, local outbox simulation when unkeyed), `/webhooks/postmark/suppressions` with constant-time Basic Auth, Turnstile-protected `/contact` delivery, and session-aware `SiteHeader` routing.

## 2026-12-15 | Naryan (with Gemini) | Worker, Supabase, R2, security headers and e2e bedrock

`M0` wires `servicesMiddleware`, Hyperdrive `db()`, `@supabase/ssr`, `ensure_rls` + `rls-backstop.test.ts`, Turnstile verification, `/media/:key` R2 ACLs, CSP nonces/security headers, and Playwright `workerd` e2e into CI. Local Supabase uses `+60` ports (`54381`–`54389`).

## 2026-12-15 | Naryan (with Gemini) | Module-by-module development plan

`docs/strategy-dev-plan.md` maps `strategy-prd.md` into 16 ordered vertical slices (`M0`–`M16`) across four phases, naming exact port sources in `limicon-app`, `CHSF Platform`, `stewards-platform-staging`, and `is-app`, Supabase migrations, parallel worktree rules, and test gates.

## 2026-12-15 | Naryan (with Gemini) | Product requirements for the Lume platform

`docs/strategy-prd.md` defines the mission, sociocratic roles, legacy migration (`user_archive`, SumApp, Dropbox), component reuse across `limicon-app`, `CHSF Platform`, `stewards-platform-staging`, and `is-app`, specifications for all 15 modules, and a four-phase delivery roadmap.

## 2026-12-14 | James (with Opus 5.5) | lumenetwork.org's DNS is on Cloudflare

The domain is registered at Dynadot, and its DNS is served by Cloudflare, in the Lume Network account. Make DNS changes there, and update `docs/config-dns.md` and its backup zone file to match. The Worker can now attach to the domain when the app replaces the current site.

## 2026-12-14 | James (with Opus 5.5) | Unit tests run with Vitest

`npm test` runs the Vitest tests once; `npm run test:watch` reruns them on save. Tests sit beside the code they test as `*.test.ts`, starting with `app/lib/search-indexing.test.ts`. `vitest.config.ts` leaves out the Cloudflare and React Router plugins, so tests don't build the app.

## 2026-12-14 | James (with Opus 5.5) | Only lumenetwork.org is open to search engines

Pages on any address but `lumenetwork.org` and `www.lumenetwork.org`, such as workers.dev, send `X-Robots-Tag: noindex, nofollow`, so copies of the site stay out of search results. Nothing needs switching when the domain moves here (`app/lib/search-indexing.ts`).

## 2026-12-14 | James (with Opus 5.5) | The public website's pages are copied into the app

lumenetwork.org's public pages now live in `app/routes/public/`, looking close to the old site, with the board's details in `app/content/board.ts`. The forms and Login button do nothing yet, and the About page leaves out the founders' video.

## 2026-12-14 | James (with Opus 5.5) | A placeholder app is live on workers.dev

lume-app now builds from Cloudflare's React Router template and serves one placeholder page at https://lume-app.lumenetwork.workers.dev. `npm run deploy` deploys from your own machine after `npx wrangler login`; the README has the other commands.

## 2026-12-08 | James (with Opus 5.5) | lume-app starts on React Router, Cloudflare and Supabase

One codebase serves the public website at lumenetwork.org and the members' app. It's React Router 8 on Cloudflare Workers, with Supabase for Postgres, sign-in and storage, similar to limicon-app (`docs/reference-limiconapp.md`).
