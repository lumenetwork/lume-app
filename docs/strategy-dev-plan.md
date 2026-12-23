# Lume Network Platform — Module-by-Module Development Plan

December 2026 · References: [`strategy-prd.md`](strategy-prd.md), [`strategy-security.md`](strategy-security.md), [`strategy-testing.md`](strategy-testing.md), [`reference-limiconapp.md`](reference-limiconapp.md), [`config-cloudflare.md`](config-cloudflare.md), [`config-supabase.md`](config-supabase.md), [`config-dns.md`](config-dns.md)

This plan turns [`strategy-prd.md`](strategy-prd.md) into **16 ordered vertical slices (`M0`–`M16`)** across four delivery phases. Each slice pairs its database migration, pure TypeScript logic, server loaders/actions, UI routes, sibling-repo port sources, and test gates so features can ship incrementally or in parallel worktrees without merge conflicts.

**Progress:** `M0`–`M7` are merged and live at https://lume-app.lumenetwork.workers.dev since 2026-12-17 (pull request #3). `M8` (Admin Console v1) is next in Phase 1. The app has served lumenetwork.org since 2026-12-19, replacing the old WordPress site. The legacy members, Gathering registrations and photos are imported; the old forum and calls aren't yet.

---

## 1. How We Build

### Roles & Ownership

| Role | Responsibilities |
|---|---|
| **Tech Stewards (James & Naryan)** | Provision cloud accounts, Worker secrets, Hyperdrive, R2, Turnstile, DNS cutover, Google OAuth, Postmark streams, and Bunny Stream; review PRs; execute production migrations and legacy import runs one command at a time after `--dry-run` verification. |
| **Feature Builders & Parallel AI Agents** | Implement vertical module slices (`M0`–`M16`) on isolated feature branches or git worktrees against local Supabase Postgres and local Vite dev servers. |

### Codebase Architecture Conventions

`lume-app` follows `limicon-app`'s server-first React Router 8 + Cloudflare Workers + Supabase Postgres pattern:

- **`supabase/migrations/<YYYYMMDDHHMMSS>_<module>.sql`:** Forward-only SQL migrations. Every table uses `UUID` primary keys, UTC `timestamptz` columns, explicit indexes on every `WHERE` and `JOIN` column in the same migration, and Row-Level Security enabled with **zero policies** (enforced automatically by the `ensure_rls` event trigger and verified by `supabase/tests/rls-backstop.test.ts`). Never edit a merged migration; follow it with a new one.
- **`app/context.ts` & `app/middleware/services.server.ts`:** Only middleware imports `cloudflare:workers`. Middleware validates the Supabase SSR session cookie on every request and injects `db()`, Supabase Auth client, `viewer`, R2 bucket, and environment config into route context. Route-tree middleware (`requireAuth`, `requireActiveMember`, `requireCircleLead`, `requireAdmin`) gates areas, while every loader and action verifies object-level access on the specific row.
- **`app/lib/<domain>.ts` + `*.test.ts`:** Pure, side-effect-free modules (`zod` schemas, permission predicates, graph/layout math, `.vtt`/ICS parsers, time-zone formatting). These carry the bulk (>50%) of our Vitest coverage.
- **`app/lib/<domain>.server.ts` + `*.server.test.ts`:** Server-only Postgres queries and external service adapters (`postmark.server.ts`, `bunny.server.ts`, `turnstile.server.ts`), tested via dependency injection or against local Postgres.
- **`app/routes/{public,auth,members,admin,webhooks}/*`:** Thin React Router 8 SSR routes delegating business rules to `app/lib/*`.
- **`scripts/migrate-*.ts`:** Idempotent migration CLIs that **default to `--dry-run`**, require an explicit `--execute` flag for writes, and are smoke-tested with cleared credential variables (`API_TOKEN= node ...`) per repository safety rules.

### Parallel Worktree Contention Rules

- **Module file isolation:** Each module owns its own `app/lib/<module>*`, `app/components/<module>/*`, and `app/routes/members/<module>*` paths.
- **Shared coordination files:** `app/routes.ts`, `cloudflare.config.ts`, and `package.json` are shared coordination files—keep route mounts in `app/routes.ts` to 1–3 line additions per slice.
- **Dependency quarantine:** Respect `.npmrc` (`min-release-age=3` and `strict-allow-scripts=true`). Any package with install scripts requires explicit review in `package.json` `allowScripts`.

### Definition of Done (Every Module Slice)

1. Local migration applies cleanly from scratch; `supabase/tests/rls-backstop.test.ts` passes (every `public` table has RLS on and 0 policies).
2. `npm test` (Vitest unit + integration), `npm run typecheck` (`cf workers types && react-router typegen && tsc -b`), and `npm run build` exit zero.
3. Playwright e2e smoke covers the module's primary user journey; zero flaky tests tolerated ([`strategy-testing.md`](strategy-testing.md)).
4. Security checklist in [`strategy-security.md`](strategy-security.md) is satisfied and any new secret is documented in its Secrets table.
5. Significant architectural decisions are recorded in [`devjournal.md`](devjournal.md).

---

## 2. Module Dependency Graph & Parallelism Map

```mermaid
flowchart TD
  M0["M0: Bedrock (Supabase, Hyperdrive, R2, Turnstile, CI)"]
  M0 --> M1["M1: Postmark Client & Public Site"]
  M0 --> M2["M2: Auth, Claiming, Invites & Onboarding"]
  M2 --> M3["M3: Legacy SQL & SumApp Importers"]
  M2 --> M4["M4: Profiles, Private Address & Survey Builder"]
  M2 --> M6["M6: Spatial Desire Map"]
  M2 --> M7["M7: Calendar, Salons & ICS Feeds"]
  M2 --> M9["M9: Circles, Setup Wizard & BlockNote Editor"]
  M2 --> M10["M10: 1:1 DMs, Circle Chats & Forum"]
  M3 --> M5["M5: Directory, Network Map & Matching"]
  M4 --> M5
  M1 --> M8["M8: Admin Console v1 & Postmark Campaigns"]
  M2 --> M8
  M4 --> M8
  M6 --> M11["M11: Bento Dashboard & Community Feed"]
  M7 --> M11
  M9 --> M11
  M10 --> M11
  M7 --> M12["M12: Sociocratic Agendas, /decision & Action Items"]
  M9 --> M12
  M7 --> M13["M13: Learning Commons & Postgres FTS"]
  M9 --> M13
  M13 --> M14["M14: Bunny Video, Transcripts & Dropbox Migration"]
  M14 --> M15["M15: Dual Public & Private Salon Podcasts"]
  M14 --> M16A["M16A: AI Query Bar & pgvector Synthesis"]
  M6 --> M16A
  M1 --> M16B["M16B: Admin-Only Shared Email Inbox"]
  M8 --> M16B
  M2 --> M16C["M16C: Annual Membership Contributions"]
```

### Parallel Workstreams by Phase

| Phase | Sequential Foundation | Parallel Track A | Parallel Track B | Parallel Track C |
|---|---|---|---|---|
| **Phase 1** | `M0` → `M2` | `M1` (Postmark + Public Contact) → `M8` (Admin + Campaigns) | `M3` (Legacy SQL & SumApp) + `M4` (Profiles & Survey) → `M5` (Directory + Network Map) | `M6` (Desire Map) & `M7` (Calendar + ICS) |
| **Phase 2** | `M2` merged | `M9` (Circles + BlockNote Editor) | `M10` (1:1 DMs, Group Chats & Forum) | After `M9`+`M7`: `M11` (Dashboard) & `M12` (Agendas + `/decision`) in parallel |
| **Phase 3** | `M7` + `M9` merged | `M13` (Learning Commons + FTS) → `M14` (Bunny Video + Transcripts + Dropbox CLI) → `M15` (Podcasts) | — | — |
| **Phase 4** | Phase 3 merged | `M16A` (AI Query Bar + `pgvector`) | `M16B` (Admin Shared Email Inbox) | `M16C` (Membership Payments) |

---

## 3. Tech Steward Infrastructure & Secrets Checklist

Provision these external resources before deploying the corresponding phase to production (local development runs with local Supabase Docker, Miniflare R2, simulated Postmark outbox, and deterministic test Turnstile tokens).

| Phase | Platform | Provisioning & Configuration Checklist | Worker / GitHub Secrets |
|---|---|---|---|
| **Before Phase 1 (`M0`–`M2`, `M8`)** | **Cloudflare** | Done 2026-12-17 ([`config-cloudflare.md`](config-cloudflare.md)): Hyperdrive config `lume-db` (`HYPERDRIVE`) to Supabase's `us-east-1` session pooler, on Workers Free; R2 bucket `lume-media` (`MEDIA`); Turnstile widget; `placement` targeted at `aws:us-east-1`; CI deploy token. Upgrade to **Workers Paid** (\$5/month) only when Free's daily request or query limits get close. | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, GitHub `CLOUDFLARE_API_TOKEN` |
| **Before Phase 1** | **Supabase** | Done ([`config-supabase.md`](config-supabase.md)): **Authentication → SMTP** through Postmark's `outbound` stream; the sign-in email template, redirect URLs and 6-digit codes. **Still to do:** Pro plan (daily backups) or scheduled `pg_dump`, now that real member data is in; Google OAuth client & callback URLs (Google sign-in is off); raise the auth email rate limit before bulk claim emails. | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (in `cloudflare.config.ts`), GitHub `SUPABASE_DB_URL` |
| **Before Phase 1** | **Postmark** | Done ([`config-postmark.md`](config-postmark.md)): server on verified `lumenetwork.org` (DKIM TXT + Return-Path CNAME in Cloudflare DNS, [`config-dns.md`](config-dns.md)); streams `outbound` (default transactional), `notifications-stream` and `broadcast` (default broadcast); the SubscriptionChange webhook on each. **Still to do:** broadcast approval, if Postmark requires it before newsletters. | `POSTMARK_SERVER_TOKEN`, `POSTMARK_WEBHOOK_AUTH` |
| **Before Phase 1 Go-Live** | **DNS Cutover** | Done: nameservers moved to Cloudflare on 2026-12-14, with the domain still registered at Dynadot; on 2026-12-19 the Worker took over `lumenetwork.org` and `www.lumenetwork.org` as Custom Domains, and Supabase's Site URL and Postmark's webhook URLs moved to lumenetwork.org ([`config-cloudflare.md`](config-cloudflare.md) → Domain). **Still to do:** cancel the old hosting ([`config-dns.md`](config-dns.md) → Still to do). | — |
| **Before Phase 3 (`M14`–`M15`)** | **Bunny Stream** | Create Bunny Stream library; enable Embed Token Auth + CDN Token Auth; disable MP4 fallback; enable built-in **Auto-Transcription**; register encode/caption webhook URL; add Bunny player origin to CSP `frame-src`. | `BUNNY_LIBRARY_ID`, `BUNNY_API_KEY`, `BUNNY_TOKEN_KEY`, `BUNNY_WEBHOOK_SECRET` |
| **Before Phase 4 (`M16A`–`M16C`)** | **AI / Email / Pay** | Create Anthropic API key (for `M16A`); add Google Workspace forwarder `contact@lumenetwork.org` → Postmark Inbound receiving subdomain (for `M16B`); select and configure payment provider account (for `M16C`). | `ANTHROPIC_API_KEY`, `POSTMARK_INBOUND_AUTH`, payment provider keys |

---

## 4. Phase-by-Phase, Module-by-Module Build Specifications

### Phase 1 — Re-Homing, Legacy Migration & Reconnection (MVP)

#### M0: Platform Bedrock — Supabase, Hyperdrive, R2, Turnstile, Security Headers & CI

- **PRD scope:** Stack foundation, server-only data access, RLS deny gate, R2 media delivery, Turnstile spam defense, CI pipeline.
- **Prerequisites:** None (first slice).
- **Sibling port sources:**
  - `../limicon-app/supabase/config.toml`
  - `../limicon-app/app/lib/db.server.ts`
  - `../limicon-app/app/lib/supabase.server.ts`
  - `../limicon-app/app/middleware/services.server.ts`
  - `../limicon-app/app/lib/security-headers.ts`
  - `../limicon-app/app/routes/media.ts`
  - `../limicon-app/app/lib/image-upload.server.ts`
  - `../limicon-app/supabase/tests/rls-backstop.test.ts`
  - `../limicon-app/.github/workflows/ci.yml`
  - `../CHSF Platform/src/lib/protect.ts`
- **Migrations & tables:**
  - `0001_foundation_rls.sql`: Creates `ensure_rls` event trigger enabling RLS on every new `public` table automatically, plus `media_objects` (`id`, `r2_key`, `uploader_id`, `scope` (`'public' | 'members' | 'circle' | 'private'`), `scope_ref_id`, `mime_type`, `byte_size`, `created_at`).
- **Target `lume-app` files:** `cloudflare.config.ts`, `supabase/config.toml`, `supabase/tests/rls-backstop.test.ts`, `app/context.ts`, `app/middleware/services.server.ts`, `app/lib/db.server.ts`, `app/lib/supabase.server.ts`, `app/lib/security-headers.ts`, `app/lib/turnstile.server.ts`, `app/lib/image-upload.server.ts`, `app/routes/media.ts`, `scripts/seed-local.ts`, `.github/workflows/ci.yml`, `playwright.config.ts`.
- **Implementation steps:**
  1. Port `supabase/config.toml` and `0001_foundation_rls.sql` so local Postgres matches hosted Supabase (`config-supabase.md`).
  2. Wire `HYPERDRIVE` and `MEDIA_BUCKET` bindings in `cloudflare.config.ts`; build `app/context.ts` and `app/middleware/services.server.ts` with `db()` and security/CSP headers.
  3. Build `app/lib/turnstile.server.ts` combining Turnstile verification (fail-closed when keys are missing outside local test mode) and Worker rate limiting.
  4. Port `/media/<key>` R2 route and magic-byte upload validator enforcing `media_objects` scope before streaming bytes.
  5. Add `rls-backstop.test.ts`, Playwright harness, and GitHub Actions CI (`npm test`, `npm run typecheck`, `npm run build`, e2e).
- **Tests & exit check:** `rls-backstop.test.ts` passes against local Supabase; security header unit tests pass; `/media/*` refuses unauthorized reads and bad MIME uploads; `npm test && npm run typecheck && npm run build` passes in CI.

#### M1: Postmark Multi-Stream Client & Public Website Wiring (`PUB-1..4`, `EML-1..2`)

- **PRD scope:** Multi-stream Postmark sending, suppression webhook sync, Turnstile-protected Contact form, session-aware Sign in/Dashboard entry point.
- **Prerequisites:** `M0`.
- **Sibling port sources:**
  - `../limicon-app/docs/config-postmark.md`
  - `../limicon-app/app/lib/email-choices.ts`
- **Migrations & tables:**
  - `0002_email_suppressions_and_contact.sql`: `email_suppressions` (`email`, `stream`, `reason`, `suppressed_at`, `created_at`), `contact_submissions` (`id`, `name`, `email`, `message`, `ip_hash`, `created_at`).
- **Target `lume-app` files:** `app/lib/postmark.server.ts`, `app/lib/email-choices.ts`, `app/routes/webhooks/postmark-suppressions.ts`, `app/routes/public/contact.tsx`, `app/components/site-header.tsx`.
- **Implementation steps:**
  1. Implement `postmark.server.ts` requiring an explicit `MessageStream` (`outbound`, `notifications-stream`, `broadcast`) on every send, validating addresses pre-flight, and capturing emails to an in-memory dev log when unkeyed in local development and tests only.
  2. Build `/webhooks/postmark-suppressions` with Basic Auth verification and idempotent upsert into `email_suppressions`.
  3. Wire `app/routes/public/contact.tsx` POST action with Turnstile verification, rate limit, DB persistence, and Postmark relay.
  4. Update `site-header.tsx` so signed-out visitors see `Sign in` (`/sign-in`) and signed-in members see `Dashboard` (`/dashboard`).
- **Tests & exit check:** Unit tests verify stream enforcement, address validation, and webhook idempotency; e2e smoke submits `/contact` with test Turnstile token and verifies local outbox capture.

#### M2: Identity, Sociocratic Roles, Invites, Account Claiming & Onboarding (`AUTH-1..6`, `ONB-1..2`, `PAY-1..2`)

- **PRD scope:** Passwordless Auth (Magic Link + OTP + Google OAuth), Returning Member Claiming from `user_archive`, Member Invite Links, Cold Public Applications + Admin Approval Queue, Resumable Onboarding (zero payment UI, complimentary 1-year term), Sociocratic Roles + Audit Log, Self-Deactivation.
- **Prerequisites:** `M0`.
- **Sibling port sources:**
  - `../limicon-app/app/lib/sign-in.server.ts`
  - `../limicon-app/app/routes/auth-callback.tsx`
  - `../limicon-app/app/routes/sign-out.tsx`
  - `../limicon-app/app/lib/admin-roles.server.ts`
  - `../limicon-app/app/lib/deactivation.server.ts`
  - `../stewards-platform-staging/src/pages/stewards/activate.astro`
  - `../is-app/src/server/invites.ts`
- **Migrations & tables:**
  - `0003_identity_roles_onboarding.sql`: `profiles`, `user_archive`, `member_preferences`, `roles`, `user_roles`, `role_audit_log`, `applications`, `invites`, `invite_hints`, `membership_periods` (with indexes on `user_archive(lower(email))`, `invites(code)`, `applications(status)`).
- **Target `lume-app` files:** `app/lib/{sign-in,post-sign-in,viewer-access,archive-claim,membership,sign-up-drafts}.server.ts`, `app/lib/invites.server.ts`, `app/lib/roles.server.ts`, `app/routes/auth/{sign-in,auth-callback,sign-out,claim,join,pending}.tsx`, `app/routes/public/sign-up.tsx`, `app/routes/members/{layout,welcome}.tsx`.
- **Implementation steps:**
  1. Port Supabase Auth Magic Link / 6-digit OTP and Google OAuth flows plus cookie session middleware.
  2. Implement case-insensitive `user_archive` match on sign-in: a matched returning member's record is claimed then and there, activating the account, linking `user_archive.claimed_by_user_id`, and granting a 1-year `complimentary_relaunch` `membership_periods` row; the welcome steps open prefilled with the legacy name, photo, bio and location (*"Welcome back to Lume"*), and the dashboard links their history at `/my-activity-history`. `/claim` stays as the outreach link: it counts the click in `auth_events` and opens `/sign-in`.
  3. Build member-generated expiring invite URLs (`/join?invite=<code>`) with optional note and connection-strength hint (`invite_hints`); redeeming auto-activates upon completing onboarding.
  4. Strip placeholder PayPal UI and payment copy from `app/routes/public/sign-up.tsx`; cold applicants create an account + `applications` (`status = 'pending'`) row and land on `/pending` behind Turnstile.
  5. Implement resumable `/welcome` flow (Profile/Survey hook → Member Introduction → Tour) and `requireActiveMember` gate on `/members/*`, plus self-deactivation.
- **Tests & exit check:** Integration tests cover all 3 entry paths (Archive Claim, Member Invite, Cold Application), verify `pending` users cannot access `/members/*`, verify role removal writes `role_audit_log`, and e2e tests sign-in → claim → onboarding completion.

#### M3: Legacy SQL & SumApp Relationship Migration CLIs (`MIG-1..3`, `MIG-5`)

- **PRD scope:** Idempotent import of ~900 historical Lume members, legacy forum categories/threads/posts/introductions, legacy events/resources, and 3 years of SumApp relationship edges.
- **Prerequisites:** `M2` (core tables exist; legacy forum/event staging tables or target columns defined).
- **Sibling port sources:** Net new (`scripts/` CLI patterns from `../limicon-app` & `../CHSF Platform`).
- **Migrations & tables:**
  - `0003b_legacy_import_staging.sql`: Adds `(legacy_source, legacy_id)` uniqueness constraints and staging/attribution tables (`legacy_forum_threads`, `legacy_forum_posts`, `legacy_events`, `legacy_resources`) or nullable `archived_author_id` foreign keys resolving automatically when `user_archive.claimed_by_user_id` is set.
- **Target `lume-app` files:** `scripts/migrate-legacy-wordpress.mjs`, `scripts/migrate-sumapp.mjs`, `app/lib/legacy-wordpress.ts` (reads the old site's WordPress dump), `app/lib/legacy-import.ts`, `app/lib/legacy-import.test.ts`.
- **Implementation steps:**
  1. Build pure parsers (`legacy-import.ts`) normalizing SQL dump records, member introductions, forum posts, historical events/resources, and SumApp member/edge exports.
  2. Build CLI runners defaulting strictly to `--dry-run` (reporting counts of creates/updates/skips and unresolved emails without touching DB unless `--execute` is passed).
  3. Re-host legacy profile avatars into R2 `media_objects` with `scope = 'members'` (or `'admin'` until claimed) and write historical edges to `connections`.
  4. Add post-claim resolution helper transferring legacy `archived_author_id` ownership seamlessly to the member's `profiles.id`.
- **Tests & exit check:** Unit & integration tests parse synthetic SQL + SumApp fixtures twice (verifying idempotency, zero duplicates, and zero leakage of `user_archive` emails); dry-run smoke test executes with cleared credentials.

#### M4: Member Profiles, Private Compliance Address & Admin Survey Builder (`PRO-1..6`)

- **PRD scope:** Core profile + avatar cropping, isolated private 501(c)(3) street address, organization affiliations, schema-driven Adult-Development Survey, inline Admin Question Builder, tabbed member profile, privacy/email prefs.
- **Prerequisites:** `M2`.
- **Sibling port sources:**
  - `../CHSF Platform/src/lib/survey-schema.ts`
  - `../CHSF Platform/src/lib/survey-builder.ts`
  - `../CHSF Platform/src/lib/survey-render.ts`
  - `../CHSF Platform/src/lib/org-affiliations-ui.ts`
  - `../limicon-app/app/lib/profiles.server.ts`
  - `../limicon-app/app/lib/photo-crop.ts`
  - `../limicon-app/app/components/photo-cropper.tsx`
- **Migrations & tables:**
  - `0004_survey_orgs_addresses.sql`: `survey_questions`, `survey_options`, `profile_answers`, `organizations`, `profile_organizations`, `private_member_addresses` (physically separated from `profiles` so directory/profile loaders never touch street addresses). Seeds the 5 initial Adult-Development survey questions (*Practices & Modalities*, *Theoretical Lineages*, *Current Growing Edge / Inquiry*, *Skills & Offerings*, *Areas to Collaborate*).
- **Target `lume-app` files:** `app/lib/survey.ts`, `app/lib/survey.server.ts`, `app/lib/profiles.server.ts`, `app/lib/photo-crop.ts`, `app/components/survey-form.tsx`, `app/components/photo-cropper.tsx`, `app/components/org-affiliation-picker.tsx`, `app/routes/members/{profile-view,settings-profile,settings-preferences}.tsx`.
- **Implementation steps:**
  1. Port CHSF's `survey-schema` and `"Other - Describe below"` conditional reveal into `SurveyForm` shared across `/welcome` and `/settings/profile`.
  2. Add inline Admin Question Builder (`?editSurvey=1`) supporting label/help edits, ordering, soft-hide, adding options/questions, and safe option-rename remapping.
  3. Port avatar zoom/crop uploader (`photo-cropper.tsx` → R2 `/media/*`) and searchable organization affiliations + inline Org Create dialog.
  4. Build `/members/:id` tabbed view (*About*, *Circles & Activity*, *Desires*) hiding empty sections and excluding `private_member_addresses` + sign-in emails.
- **Tests & exit check:** Unit tests verify survey validation and option-rename remapping; integration test confirms peer profile queries never return `private_member_addresses`; e2e updates profile, uploads avatar, and toggles preferences.

#### M5: Friendly Directory, Force-Directed Network Map & Member Matching (`DIR-1..4`, `NET-1..6`, `MAT-1`)

- **PRD scope:** Active-member Directory with Organization toggle, `d3-force` inline SVG Network Map with SumApp history + Alumni layer toggle + Org layer toggle, 1–4 connection logging, deterministic peer matching.
- **Prerequisites:** `M3` (SumApp edges) + `M4` (profiles, survey tags, orgs).
- **Sibling port sources:**
  - `../CHSF Platform/src/lib/network-map-layout.ts`
  - `../CHSF Platform/src/lib/network-map-config.ts`
  - `../CHSF Platform/src/lib/connections.ts`
  - `../CHSF Platform/src/lib/region-aliases.ts`
  - `../CHSF Platform/src/lib/matching.ts`
- **Migrations & tables:**
  - `0005_connections.sql`: `connections` (`id`, `source_kind` (`'profile' | 'archive'`), `source_id`, `target_kind`, `target_id`, `strength` (`1..4`), `reason`, `source` (`'member' | 'sumapp' | 'invite'`), `created_at`, `updated_at`) with indexes on endpoints.
- **Target `lume-app` files:** `app/lib/network-map-layout.ts`, `app/lib/network-map-config.ts`, `app/lib/connections.ts`, `app/lib/region-aliases.ts`, `app/lib/matching.ts`, `app/lib/directory.server.ts`, `app/components/network-map/svg-map.tsx`, `app/components/connection-dialog.tsx`, `app/routes/members/{directory,network}.tsx`.
- **Implementation steps:**
  1. Port CHSF's `network-map-layout.ts` (`d3-force`, golden-angle spiral, isolate asteroid belt, top-4 backbone, hub exclusion + centroid placement, Louvain clustering, ambient sinusoidal float) into pure TypeScript with unit tests.
  2. Build `/directory` showing **active, claimed, non-hidden members only**, with search (`region-aliases.ts`), Circle/survey tag filters, **Organizations** filter toggle, detail modal, and 1–4 connection logger with live stroke preview.
  3. Build `/network` interactive SVG canvas with pan/zoom, drag-to-pin/reheat, node detail drawer, **Show Alumni / Past Members** toggle (muted halo styling, zero private contact info), and **Show Organizations** toggle.
  4. Port `matching.ts` to power *"Peers exploring similar inquiries"* on `/directory` and `/network`.
- **Tests & exit check:** Unit tests cover layout determinacy, hub exclusion, and matching scores; integration test verifies unclaimed `user_archive` rows **never** appear in `/directory` and expose zero email/address fields on `/network`; e2e filters directory, logs a connection, and toggles Alumni/Org map layers.

#### M6: Spatial Desire Map — Sticky-Note Wishing Canvas (`DES-1..6`)

- **PRD scope:** Pan/zoom sticky-note whiteboard (`/desires`), `+1` resonance scaling, drag-to-connect arrows, detail/comments drawer, promote desire cluster to Salon/Circle, reusable Whiteboard Mode component.
- **Prerequisites:** `M2`.
- **Sibling port sources:** Net new (data model cues from `../is-app/docs/spec-wishes.md`).
- **Migrations & tables:**
  - `0006_desire_wall.sql`: `desires` (`id`, `scope` (`'global' | 'circle' | 'topic'`), `scope_ref_id`, `author_id`, `title`, `body`, `category`, `color`, `pos_x`, `pos_y`, `status` (`'open' | 'scheduled' | 'circle_formed' | 'archived'`), `promoted_event_id`, `promoted_circle_id`, `created_at`), `desire_votes`, `desire_links`, `desire_comments`.
- **Target `lume-app` files:** `app/lib/desire-wall.ts`, `app/lib/desire-wall.server.ts`, `app/components/desire-wall/{canvas,sticky-card,detail-drawer}.tsx`, `app/routes/members/desires.tsx`.
- **Implementation steps:**
  1. Build `desire-wall.ts` defining sticky scale factors from vote counts, link validation (no self-loops/duplicates), and coordinate bounds.
  2. Build reusable `<DesireWallCanvas />` supporting pan/zoom, dragging sticky position (debounced persist), 1-click `+1` toggle, SVG curved arrows between linked notes, and a side detail drawer with supporters + comments.
  3. Wire **"Schedule a Salon / Event"** (deep-linking to `/events/new?desires=<ids>`) and **"Start a Circle"** (Phase 2 hook), notifying `+1` supporters via Postmark `notifications-stream`.
- **Tests & exit check:** Unit tests verify scaling math and link validation; integration tests cover `+1` idempotency and status promotion; e2e posts a sticky note, `+1`s it, links two notes, and adds a comment.

#### M7: Timezone-Aware Calendar, Salons, Events & ICS Feeds (`CAL-1..7`)

- **PRD scope:** timezone-aware calendar (List and Monthly), open member event creation, Cross-Posted / External Event flag, RSVPs, gated meeting URLs, My Schedule, live ICS feeds, change/cancel Postmark alerts.
- **Prerequisites:** `M2` (optional link from `M6`).
- **Sibling port sources:**
  - `../limicon-app/app/lib/calendar.ts`
  - `../limicon-app/app/lib/zoned-time.ts`
  - `../limicon-app/app/lib/viewer-zone.server.ts`
  - `../limicon-app/app/lib/rsvps.server.ts`
  - `../limicon-app/app/lib/schedule.server.ts`
  - `../limicon-app/app/components/schedule-calendar.tsx`
  - `../limicon-app/app/components/calendar-subscribe.tsx`
  - `../CHSF Platform/src/lib/ics.ts`
- **Migrations & tables:**
  - `0007_events_and_rsvps.sql`: `events` (`id`, `title`, `description`, `category`, `starts_at`, `duration_minutes`, `timezone`, `location_kind`, `meeting_url`, `venue_text`, `is_external_crosspost`, `circle_id`, `host_id`, `status`, `origin_desire_ids`, `created_at`), `event_cohosts`, `event_rsvps`, `member_calendar_tokens`.
- **Target `lume-app` files:** `app/lib/{calendar,zoned-time,ics}.ts`, `app/lib/{events,rsvps,viewer-zone}.server.ts`, `app/components/{schedule-calendar,calendar-subscribe,event-form}.tsx`, `app/routes/members/{calendar,event-detail,event-edit}.tsx`, `app/routes/calendar-ics.ts`.
- **Implementation steps:**
  1. Port `zoned-time.ts` and `calendar.ts` for UTC-to-viewer-timezone rendering (including DST boundaries) across Monthly and List views.
  2. Build `/events/new` and `/events/:id/edit` open to any active member, including the **Cross-posted / External Event** checkbox rendering a distinct badge.
  3. Implement 1-click RSVPs, gated meeting link display (active members/RSVPs only), *My Schedule*, and tokenized live ICS feeds (`/calendar.ics`, `/calendar/my/:token.ics`).
  4. Send `outbound` Postmark emails to RSVPed members when an event's time changes or cancels, and auto-link `origin_desire_ids` (`M6`) on creation.
- **Tests & exit check:** Unit tests verify DST conversions and `.ics` RFC-5545 escaping; integration test ensures unauthenticated/non-RSVP requests never receive `meeting_url`; e2e creates an event, RSVPs, and downloads `.ics`.

#### M8: Admin Console v1 & Postmark Broadcast Campaigns (`ADM-1..4`, `EML-3`)

- **PRD scope:** Admin approval queue, `user_archive` + active user management, claim-invite triggers, role audit, CSV exports, analytics, and Postmark segment broadcast composer (retiring Mailchimp).
- **Prerequisites:** `M1`, `M2`, `M4`.
- **Sibling port sources:**
  - `../limicon-app/app/routes/admin/`
  - `../limicon-app/app/lib/admin-users.server.ts`
  - `../stewards-platform-staging/src/pages/stewards/email/campaigns.astro`
  - `../stewards-platform-staging/src/lib/email-segments.ts`
- **Migrations & tables:**
  - `0008_email_campaigns.sql`: `email_campaigns` (`id`, `subject`, `body_html`, `body_text`, `segment_filter`, `status`, `created_by`, `sent_at`, `stats_json`), `email_campaign_recipients`.
- **Target `lume-app` files:** `app/lib/admin-users.server.ts`, `app/lib/email-campaigns.server.ts`, `app/lib/email-segments.ts`, `app/routes/admin/{layout,overview,applications,people,campaigns,analytics}.tsx`.
- **Implementation steps:**
  1. Build `requireAdmin`-gated `/admin` layout with Overview metrics (claim rate, active members, upcoming events, pending apps) and CSV export routes.
  2. Build `/admin/applications` (1-click approve/decline with Postmark notification) and `/admin/people` (search active + ~900 `user_archive` rows, send individual or batch claim-account emails, manage roles with required reason, deactivate/reactivate).
  3. Port WEAll's Segment Campaign Builder to Postmark `/email/bulk` (`broadcast` stream): audience filters (*All active*, *Circle X*, *Unclaimed archive batch*, *Expiring in 14 days*), suppression filtering (`email_suppressions`), HTML preview, test send, and mandatory *"Email N recipients?"* confirmation.
- **Tests & exit check:** Permission tests ensure non-admins get 403 on all `/admin/*` routes and actions; campaign tests verify suppressed addresses are excluded and batch pacing respects limits; e2e approves a pending applicant and previews/test-sends a campaign.

---

### Phase 2 — Self-Organizing, Circles & Sociocratic Governance

#### M9: Circles, Guided Setup Wizard, Circles Map & BlockNote Widget Editor (`CIR-1..4`, `BLK-1..4`, `PUB-5`)

- **PRD scope:** Seeded General Circle, open member Circle creation via Guided Setup Wizard, Circles Map, MPL-2.0 BlockNote in-page widget editor with 30s locks and version restore, Admin editing of public pages.
- **Prerequisites:** `M2` (`M6`, `M7` integrate into widgets once present).
- **Sibling port sources:**
  - `../stewards-platform-staging/src/pages/stewards/circles/sociocracy.astro`
  - `../stewards-platform-staging/src/pages/stewards/circles/[slug]/setup.astro`
  - `../CHSF Platform/docs/block-editor/ARCHITECTURE.md`
  - `../CHSF Platform/src/lib/blocks/registry.ts`
  - `../CHSF Platform/src/lib/blocks/schema.ts`
  - `../CHSF Platform/src/lib/blocks/adapter.ts`
  - `../CHSF Platform/src/lib/blocks/widgets.ts`
  - `../CHSF Platform/src/lib/blocks/embed.ts`
- **Migrations & tables:**
  - `0009_circles_and_block_pages.sql`: `circles` (seeded with **General Circle**), `circle_members` (`circle_id`, `profile_id`, `role` (`'lead' | 'member'`), `status` (`'pending' | 'active'`), `joined_at`), `pages` (`id`, `kind` (`'circle' | 'site'`), `circle_id`, `slug`, `content_json`, `schema_version`, `version_number`), `page_versions`, `page_locks`.
- **Target `lume-app` files:** `app/lib/blocks/{registry,schema,adapter,widgets,embed}.ts`, `app/lib/blocks/license-audit.test.ts`, `app/lib/{circles,pages}.server.ts`, `app/components/blocks/{block-renderer,page-editor,widget-renderer}.tsx`, `app/routes/members/{circles,circles-map,circle-new,circle-page}.tsx`, `app/routes/admin/site-pages.tsx`.
- **Implementation steps:**
  1. Install `@blocknote/core` and `@blocknote/react` (MPL-2.0 **only**); add `license-audit.test.ts` verifying zero `@blocknote/xl-*`, GPL, or AGPL packages exist in `package-lock.json`.
  2. Port CHSF's block schema validator, 56-pair turn-into conversions, custom `columns`/`column` blocks, embed host allowlist, 30s heartbeat `page_locks` (423 banner + Admin takeover), and `page_versions` snapshot/restore.
  3. Build `/circles/new` Guided Setup Wizard (purpose, parent circle, auto-join vs. approval, Lume-wide vs. Circle-only chat, starter widgets) generating the Circle's initial `pages` document immediately.
  4. Build `/circles/map` nested sociocratic visualizer and `/circles/:slug` (`?edit=1` for Circle Leads/Admins), plus wire `PUB-5` Admin public-page editing (`kind = 'site'`).
- **Tests & exit check:** Property/round-trip tests validate `fromEditor(toEditor(doc))` and all 56 turn-into pairs; lock concurrency tests verify 423 conflict; e2e creates a Circle via Wizard, edits blocks/widgets, saves, and restores a prior version.

#### M10: 1:1 Direct Messaging, Circle Group Chats & Threaded Forum (`MSG-1..4`)

- **PRD scope:** Private 1:1 DMs (never visible to Admins), multi-member & Circle chats, threaded Forum (including Member Introductions + migrated legacy Lume threads + Whiteboard Mode), Code of Conduct reporting.
- **Prerequisites:** `M2` (`M3` for migrated threads, `M6` for Whiteboard Mode, `M9` for Circle chat scope).
- **Sibling port sources:**
  - `../limicon-app/app/lib/chats.server.ts`
  - `../limicon-app/app/lib/chat-message.server.ts`
  - `../limicon-app/app/lib/mentions.ts`
  - `../limicon-app/app/lib/reactions.ts`
  - `../limicon-app/app/lib/community.server.ts`
  - `../limicon-app/app/routes/members/chats.tsx`
  - `../limicon-app/app/routes/members/chat.tsx`
  - `../limicon-app/app/routes/members/chat-group.tsx`
- **Migrations & tables:**
  - `0010_messaging_and_forum.sql`: `chat_threads`, `chat_participants`, `chat_messages`, `forum_categories`, `forum_topics` (with `mode` `'threaded' | 'whiteboard'`), `forum_posts`, `reactions`, `moderation_reports`.
- **Target `lume-app` files:** `app/lib/{mentions,reactions}.ts`, `app/lib/{chats,forum,moderation}.server.ts`, `app/components/{chat-conversation,reaction-bar,forum-thread}.tsx`, `app/routes/members/{messages,chat-detail,forum,forum-topic}.tsx`.
- **Implementation steps:**
  1. Port `chats.server.ts` enforcing DM opt-out preferences, unread counters, and strict participant-only queries (zero Admin read endpoints for 1:1 DMs).
  2. Wire Circle chats respecting each Circle's `Lume-wide` vs. `Circle-only` visibility toggle, plus offline Postmark `notifications-stream`.
  3. Build `/forum` displaying seeded categories (including Member Introductions), migrated legacy Lume discussions from `M3`, and per-topic **Whiteboard Mode** reusing `<DesireWallCanvas scope="topic" />` (`M6`).
  4. Add Code of Conduct report actions feeding `/admin/reports`.
- **Tests & exit check:** Integration tests prove Admins cannot query private 1:1 DMs and non-members cannot read private Circle chats; e2e sends a 1:1 DM, reacts in a Circle chat, and posts in `/forum`.

#### M11: Bento Dashboard & Blended Community Feed (`DSH-1..4`)

- **PRD scope:** Personalized Bento Dashboard, Recent arrivals panel, Admin-pinned community pulse questions (collapsing once answered), community wall & inline polls.
- **Prerequisites:** `M6`, `M7`, `M9`, `M10`.
- **Sibling port sources:**
  - `../stewards-platform-staging/src/pages/stewards/dashboard.astro`
  - `../limicon-app/app/lib/updates.server.ts`
- **Migrations & tables:**
  - `0011_dashboard_and_pulse.sql`: `community_posts`, `community_polls`, `community_poll_votes`, `community_questions` (`pinned`, `expires_at`), `community_question_answers`, `dashboard_layouts`.
- **Target `lume-app` files:** `app/lib/dashboard.server.ts`, `app/lib/recent-arrivals.server.ts`, `app/components/dashboard/{bento-grid,pinned-questions,community-feed}.tsx`, `app/routes/members/dashboard.tsx`.
- **Implementation steps:**
  1. Compose `/dashboard` Bento panels (Upcoming Salons, My Circles, Unread Messages, Recent Desires, Action Items).
  2. Keep the **Recent arrivals** panel (built: `listRecentArrivals` in `app/lib/recent-arrivals.server.ts`), ordered by `profiles.onboarding_completed_at`.
  3. Build Admin-pinned pulse questions (max 3 active) that collapse per viewer upon answering and unlock collective answers, plus wall posts and inline polls.
- **Tests & exit check:** Integration tests verify answered pulse questions stay collapsed per user; e2e opens `/dashboard`, answers a pinned question, and votes in a poll.

#### M12: Sociocratic Governance — Meeting Agendas, `/decision` Tool & Action Items (`GOV-1..5`)

- **PRD scope:** Collaborative meeting agendas/minutes on Calendar meetings, inline `/decision` consent block, Circle Meeting Logs, Decision Logs with review-date resurfacing, Action Items.
- **Prerequisites:** `M7`, `M9`.
- **Sibling port sources:**
  - `../stewards-platform-staging/src/pages/api/circles/decisions.ts`
  - `../is-app/src/components/iv/widgets/decision-log-widget.tsx`
- **Migrations & tables:**
  - `0012_sociocratic_governance.sql`: `meeting_notes`, `decisions` (`id`, `circle_id`, `meeting_id`, `proposal`, `proposer_id`, `consent_notes`, `status`, `review_date`, `video_id`, `video_timestamp_sec`, `created_at`), `issue_documents`, `action_items`.
- **Target `lume-app` files:** `app/lib/governance.server.ts`, `app/components/governance/{meeting-workspace,decision-modal,decision-log,action-items}.tsx`, `app/routes/members/{meeting-workspace,decisions}.tsx`.
- **Implementation steps:**
  1. Build `/events/:id/meeting` workspace attaching collaborative agenda proposals and minutes to any Circle/governance event.
  2. Add `/decision` slash command / toolbar block recording proposal, proposer, consenting participants, clarifying questions/objections, status, and **Review / Resurface Date**.
  3. Wire live `decisions` and `meetings` widgets in `M9` BlockNote pages plus resurfacing alerts on Circle Lead dashboards when `review_date <= today`.
- **Tests & exit check:** Unit/integration tests verify decision resurfacing queries and Circle ACLs; e2e proposes an agenda item, logs a `/decision` with a review date, and verifies it renders in the Circle's `decisions` widget.

---

### Phase 3 — Living Knowledge Archive, Bunny Video, Transcripts & Podcasts

#### M13: Learning Commons, Updates & Full-Text Search (`COM-1..4`)

- **PRD scope:** Central `/commons` repository, R2 document uploads, Updates/Storytelling posts, event-to-Commons capture, Postgres `tsvector` full-text search with snippet highlights.
- **Prerequisites:** `M7`, `M9`.
- **Sibling port sources:**
  - `../CHSF Platform/src/pages/api/commons.ts`
  - `../stewards-platform-staging/src/pages/stewards/commons.astro`
  - `../limicon-app/app/routes/members/updates.tsx`
- **Migrations & tables:**
  - `0013_learning_commons_fts.sql`: `commons_resources` (`id`, `kind`, `title`, `body_markdown`, `external_url`, `media_id`, `circle_id`, `event_id`, `visibility` (`'public' | 'members_only' | 'circle_only'`), `author_id`, `tags`, `search_vector tsvector` generated column + GIN index).
- **Target `lume-app` files:** `app/lib/commons.server.ts`, `app/routes/members/{commons,commons-detail,updates}.tsx`.
- **Implementation steps:**
  1. Build `/commons` browse, tag/Circle/type filtering, R2 document upload (PDF/DOCX/TXT/MD with magic-byte check), and Updates/Storytelling authoring.
  2. Connect post-event resource upload hook (`CAL-7`) directly into `commons_resources`.
  3. Implement ranked `websearch_to_tsquery` + `ts_headline` full-text search respecting `visibility` and Circle membership.
- **Tests & exit check:** Integration tests verify `circle_only` resources never leak to non-members in search results; e2e uploads a resource, attaches it to an event, and finds it via FTS.

#### M14: Bunny Stream Video Pipeline, Automated Transcripts, Spoken Search & Archive Media Migration (`VID-1..5`, `MIG-4`)

- **PRD scope:** Direct TUS uploads to Bunny Stream, signed expiring playback tokens, Bunny built-in auto-transcription + `.vtt`/`.srt` override, interactive click-to-seek transcript viewer, cross-archive spoken search, batch migration of ~300 GB Dropbox + ~29 GB Google Drive archives.
- **Prerequisites:** `M13` + Tech Steward Bunny Stream setup.
- **Sibling port sources:**
  - `../is-app/docs/design-video.md`
- **Migrations & tables:**
  - `0014_videos_and_transcripts.sql`: `videos` (`id`, `bunny_video_id`, `uploader_id`, `circle_id`, `event_id`, `title`, `description`, `duration_seconds`, `visibility`, `status`, `r2_archive_key`, `created_at`), `video_transcript_segments` (`id`, `video_id`, `start_ms`, `end_ms`, `speaker`, `text`, `search_vector tsvector` + GIN index).
- **Target `lume-app` files:** `app/lib/vtt.ts`, `app/lib/vtt.test.ts`, `app/lib/bunny.server.ts`, `app/lib/videos.server.ts`, `app/components/video/{tus-uploader,bunny-player,transcript-viewer}.tsx`, `app/routes/members/{videos,video-watch}.tsx`, `app/routes/webhooks/bunny.ts`, `scripts/migrate-dropbox-gdrive.ts`.
- **Implementation steps:**
  1. Build `bunny.server.ts` for TUS upload signature generation, signed expiring embed/CDN playback URLs (with MP4 fallback off), and CSP `frame-src` inclusion on watch routes.
  2. Build pure `.vtt`/`.srt` cue parser (`vtt.ts`) and `/webhooks/bunny` handler ingesting encode completion + Bunny's built-in auto-generated captions into `video_transcript_segments`, plus manual `.vtt`/`.srt` upload override UI.
  3. Build `/videos/:id` pairing Bunny's player iframe/JS bridge with `<TranscriptViewer />`: highlights active cue during playback and **seeks + plays immediately on segment click** (supporting `?t=<seconds>` deep links).
  4. Extend `/commons` FTS to query `video_transcript_segments` and return `?t=` spoken-quote deep links.
  5. Build `scripts/migrate-dropbox-gdrive.ts` (`--dry-run` default) transferring ~300 GB Dropbox videos to Bunny Stream and ~29 GB Google Drive files to Bunny Stream / R2 with manifest resume support.
- **Tests & exit check:** Unit tests verify `.vtt`/`.srt` parsing and Bunny token/webhook HMAC verification; e2e smoke clicks a transcript line, verifies player seek parameter updates, and deep-links from `/commons` search into `?t=`.

#### M15: Two-Part Salons & Dual Public/Private Podcast RSS Feeds (`POD-1..4`)

- **PRD scope:** Two-part Salon publishing (Part 1 Public Good + Part 2 Members-Only), `/podcast.xml` public RSS feed, `/podcast/<member-feed-token>.xml` revocable private member RSS feed with R2 `Range` streaming.
- **Prerequisites:** `M14`.
- **Sibling port sources:** Net new (using R2 streaming pattern from `M0`).
- **Migrations & tables:**
  - `0015_podcasts.sql`: `podcast_episodes` (`id`, `scope` (`'public' | 'members_only'`), `title`, `show_notes`, `audio_r2_key`, `duration_seconds`, `byte_size`, `video_id`, `event_id`, `published_at`), `member_podcast_tokens` (`profile_id`, `token_hash`, `rotated_at`, `revoked_at`).
- **Target `lume-app` files:** `app/lib/podcast-rss.ts`, `app/lib/podcast-rss.test.ts`, `app/lib/podcasts.server.ts`, `app/routes/public/{podcast,podcast-xml}.tsx`, `app/routes/podcast-private.ts`.
- **Implementation steps:**
  1. Build pure RSS 2.0 + iTunes XML serializer (`podcast-rss.ts`) escaping CDATA/XML entities cleanly.
  2. Build public `/podcast` directory and `/podcast.xml` feed for Part 1 Public Good Salon episodes (with public R2 audio enclosure URLs).
  3. Build private `/podcast/:memberToken.xml` feed and token-checked R2 HTTP `Range` audio streaming route; invalidate token automatically upon rotation or member deactivation.
- **Tests & exit check:** Unit tests validate RSS XML structure; integration test confirms deactivated members' podcast tokens return 403/404 for both RSS and enclosure audio; e2e publishes a two-part Salon and checks both feeds.

---

### Phase 4 — Collective Intelligence, Shared Inbox & Financial Sustainability

#### M16A: AI Smart Community Query Bar & `pgvector` Synthesis (`DSH-5`, `COM-5`, `MAT-2`)

- **PRD scope:** Natural-language text + voice query bar on Dashboard, `pgvector` semantic search + Claude API synthesis with cited member/doc/`?t=` video links, semantic member matching.
- **Prerequisites:** Phase 3 (`M13`, `M14`) + `ANTHROPIC_API_KEY`.
- **Sibling port sources:** `../limicon-app/app/lib/voice-notes.ts`, `../limicon-app/app/lib/member-match.server.ts`.
- **Migrations & tables:** `0016_pgvector_intelligence.sql` (enables `vector` extension, adds `knowledge_embeddings` table with ACL metadata `visibility` & `circle_id` + HNSW index).
- **Target files:** `app/lib/ai-search.server.ts`, `app/lib/voice-notes.ts`, `app/components/dashboard/smart-query-bar.tsx`.
- **Exit check:** Integration tests verify ACL filtering runs *before* synthesis context assembly so private Circle content never leaks in LLM answers.

#### M16B: Admin-Only Shared Inbound Email Inbox (`EML-4`)

- **PRD scope:** Lower-priority Admin-only shared inbox receiving `contact@lumenetwork.org` forwards via Postmark Inbound Webhook and tracking replying Admins.
- **Prerequisites:** `M1`, `M8` + Google Workspace forwarder to Postmark Inbound subdomain.
- **Sibling port sources:** `../stewards-platform-staging/src/pages/stewards/email/index.astro`, `../stewards-platform-staging/src/pages/api/email/threads.ts`.
- **Migrations & tables:** `0017_shared_email_inbox.sql` (`email_threads`, `email_messages`).
- **Target files:** `app/routes/webhooks/postmark-inbound.ts`, `app/routes/admin/email-inbox.tsx`, `app/lib/email-inbox.server.ts`.
- **Exit check:** Non-admins receive 403 on `/admin/email/inbox`; inbound webhook deduplicates retries by Postmark `MessageID`.

#### M16C: Annual Membership Contributions & Renewals (`PAY-3`)

- **PRD scope:** Activate provider-agnostic `membership_periods` renewals with tiered contributions, 100% scholarship/comp codes, and 14-day pre-expiry Postmark reminders once Lume selects its payment processor.
- **Prerequisites:** `M2` + payment processor decision.
- **Sibling port sources (if Stripe):** `../limicon-app/app/lib/stripe.server.ts`, `../limicon-app/app/lib/checkout.server.ts`, `../limicon-app/app/lib/discount-codes.server.ts`, `../limicon-app/app/routes/stripe-webhook.ts`.
- **Target files:** `app/lib/payments.server.ts`, `app/routes/members/membership.tsx`, `app/routes/webhooks/payments.ts`.
- **Exit check:** Webhook signature verification + idempotent term extension tests pass; 100% scholarship codes bypass checkout cleanly.
