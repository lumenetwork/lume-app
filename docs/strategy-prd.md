# Lume Network Platform — Product Requirements Document (PRD)

December 2026 · References: [`Lume Transformation Architecture.pdf`](Lume%20Transformation%20Architecture.pdf), [`reference-limiconapp.md`](reference-limiconapp.md), [`reference-iswebapp.md`](reference-iswebapp.md), [`strategy-security.md`](strategy-security.md), [`strategy-testing.md`](strategy-testing.md)

Lume Network gets one integrated, PWA-installable web application at `lumenetwork.org` uniting its public website and its authenticated members' platform—replacing the legacy custom website, Mailchimp, SumApp, Dropbox, and scattered Google Drive folders.

---

## 1. Guiding Mission, Ethos & Architecture Overview

### Identity & History

Founded in 2011 by Jennifer Garvey Berger, Carolyn Coughlin, and Keith Johnston (originally Growth Edge Network; registered as a New Zealand charity in 2014; converted in 2025 to a United States entity applying for 501(c)(3)–509(a)(2) public charity status), Lume Network serves over 150 active practitioners, researchers, writers, coaches, and enthusiasts across more than a dozen countries, alongside a historical archive of roughly 900 past members.

### Guiding Mission

Support practitioners, researchers, and curious peers with a deep interest in adult development to think, inquire, and learn together—expanding perspectival capacity and supporting transformational change in individuals, organizations, and a complex, volatile world, while stewarding open public goods (public Salon segments, public podcasts, and discoverable adult-development insights) in service of Lume's public charity mission.

### Ethos & Cultural Commitments

- **Holding expertise lightly:** Lume is neither a school teaching settled answers nor an arena for experts to debate superiority. It is a welcoming inquiry space where peers bring curiosity, hold models lightly, and let their ideas and practices be stretched on their growing edges.
- **Four core platform pillars:**
  1. **To see ourselves & connect** — rich member profiles, a warm directory, and a living relationship and circle map.
  2. **To self-organize** — low-friction sociocratic Circles, customizable Circle pages, a visual Desire Map, and member-hosted Salons, local chapters, and practice groups.
  3. **To make decisions & evaluate results** — transparent sociocratic agendas, consent-based decision logs, and scheduled decision review and resurfacing dates.
  4. **To act as collective memory & a knowledge resource** — a searchable Learning Commons uniting resources, Bunny Stream salon recordings, clickable timestamped transcripts, and dual public/private podcasts.
- **Operational ethos:** Simplicity, accessibility, customizability, minimal tool sprawl, and sustainable charity operating costs (roughly \$20–\$50/month baseline across Cloudflare Workers Paid, Postmark, Bunny Stream, and Cloudflare R2/Supabase).

### Platform Flow Overview

```mermaid
flowchart LR
  visitor["Public Visitor"] --> pub["Public Website & Public Podcast"]
  visitor --> auth["Sign-In / Claim / Invite / Apply"]
  auth --> profile["Profile, Survey & Preferences"]
  profile --> dash["Dashboard & Community Feed"]
  dash --> dir["Directory, Network Map & Matching"]
  dash --> desires["Desire Map (Whiteboard Canvas)"]
  dash --> circles["Circles Map & BlockNote Circle Zones"]
  circles --> gov["Meetings, Agendas & Decision Logs"]
  circles --> commons["Learning Commons, Bunny Video & Podcasts"]
  dash --> cal["Calendar, Salons & ICS Feeds"]
  dash --> msg["1:1 DMs, Group Chats & Forum"]
  admin["Admin Console"] --> people["Applications, User Archive & Roles"]
  admin --> email["Postmark Campaigns & Shared Inbox"]
```

---

## 2. Users, Sociocratic Roles & Access Model

Lume operates sociocratically with **Members** rather than a Stewards/Partners split, while supporting affiliated Organizations as an optional filterable entity on the Directory and Network Map.

| Role | Who | Access & Capabilities | Notes |
|---|---|---|---|
| **Public Visitor** | Anyone without a session | Views public website pages, listens to the Public Salon Podcast (`/podcast.xml`), submits Contact inquiries, applies to join, redeems a member invite link, or claims a legacy account. | No access to member routes, directory, or member-only media. |
| **Applicant (`pending`)** | Visitor who submitted a cold public application | Sees a pending-approval screen until an Admin approves or declines. | Cannot browse members, circles, or events. |
| **Alumni / Unclaimed (`user_archive`)** | Roughly 900 historical members from the legacy SQL export and SumApp | No active session until claimed. Email, street address, and raw contact details stay strictly **Admin-only**. Never listed in the Member Directory. | Historical members with imported SumApp connections may appear on the **Network Map** under an optional **Alumni / Past Members** toggle (name and historical connection edges only, zero private contact details) and upgrade in-place to active **Member** nodes upon claiming. |
| **Member (`active`)** | Claimed archive members, invite-link signups, and approved applicants | Full member access: edit profile/survey and privacy preferences, browse Directory & Network Map, message peers, post/vote/link on the Desire Map, join or **create any Circle** via the Setup Wizard, RSVP to or host Events/Salons, contribute to meeting agendas, and browse/upload to the Learning Commons. | Primary day-one role. |
| **Circle Lead** | Member stewarding a specific Circle | Member capabilities plus edit rights over that Circle's BlockNote widget page, membership join policy (auto-join vs. approval), Circle chat visibility, and Circle meeting/decision logs. | Any active member who creates a Circle starts as its Circle Lead and may add co-leads. |
| **Admin** | Platform stewards/operators | Full access inside `/admin`: approves/rejects applicants, manages active users, `user_archive`, and roles (with audit reasons), edits profile/survey schema and public site content, sends Postmark broadcast campaigns, views analytics, and reads/replies in the Admin-only Shared Email Inbox. | Admins can grant Admin to any active member and remove it from any Admin except the last active one; all role removals record a reason and actor. |
| **Tech Steward** | Infrastructure/repo stewards | Process role holding GitHub `lumenetwork` org, Cloudflare, Supabase, Postmark, and Bunny secrets, migrations, and deploys; may also coordinate as a Circle inside the app. | Not granted by an in-app database flag alone. |

---

## 3. Technical Stack, Security Invariants & Sibling Component Sourcing

### Runtime & Infrastructure Stack

| Layer | Choice | Details |
|---|---|---|
| **Framework & UI** | React Router 8 (TypeScript), Tailwind CSS v4, `zod` | Server-rendered on Cloudflare Workers (`vite` + `@cloudflare/vite-plugin`); installable as a PWA. |
| **Hosting & Storage** | Cloudflare Workers (`lume-app`, `aws:us-east-1`), Cloudflare R2 | Single Worker next to the database; R2 assets served through `/media/<key>` with per-asset authorization checks. Hyperdrive requires Workers Paid (\$5/month). |
| **Database** | Supabase Postgres (`us-east-1`) via Cloudflare Hyperdrive | `postgres` driver in server-only code (`*.server.ts`, loaders, actions). Supabase Data API is **off**; `ensure_rls` trigger plus an automated test enforce RLS enabled with **zero policies** on every table. |
| **Authentication** | Supabase Auth (`@supabase/ssr`) | `SameSite=Lax` HTTP-only cookie sessions supporting Email **Magic Link** (with 6-digit OTP fallback) and **Google OAuth**. |
| **Email** | Postmark (\$15/month Basic plan) | Replaces Mailchimp. Separate message streams for Sign-in SMTP, Account/Event Transactional, Opt-in Notifications, and Broadcast Campaigns, plus Inbound Webhook fed via forwarding from `lumenetwork.org` Google Workspace MX. |
| **Video & Audio** | Bunny Stream + Cloudflare R2 | Bunny Stream handles adaptive HLS transcoding, pay-per-GB storage, signed expiring embed/CDN tokens, and built-in automated transcription (replacing ~300 GB Dropbox and ~29 GB Google Drive video embeds). R2 stores podcast audio, documents, avatars, and optional cold video backups. |
| **Testing** | Vitest + Playwright (Chromium) | Pyramid targeting >50% unit tests, <40% integration, <10% e2e; zero-flake policy ([`strategy-testing.md`](strategy-testing.md)). |

### Security Invariants

All features uphold [`strategy-security.md`](strategy-security.md):
- **One server-only data path:** Browser code never queries Postgres directly; every loader and action checks object-level permissions, not only route/area middleware.
- **Public form defense:** Contact, cold sign-up, and other unauthenticated POST endpoints verify Cloudflare Turnstile and enforce Worker rate limits, failing closed if keys are missing.
- **Content & upload hygiene:** Rich text and block payloads pass strict allowlist validation and sanitization (`zod` + protocol/embed host allowlists); file uploads verify magic bytes and serve with safe content types; CSP headers allow only trusted origins (including Bunny Stream's player domain for video routes).
- **Webhook safety:** Postmark and Bunny webhooks authenticate every call and handle duplicate/retried deliveries idempotently.

### Sibling Platform Component Sourcing Matrix

`lume-app` runs on `limicon-app`'s exact runtime stack, while borrowing pure TypeScript modules, React islands, UX flows, and schemas from `CHSF Platform` (Astro + D1), `stewards-platform-staging` / WEAll (Astro + D1), and `is-app` (Next.js + Hono + Drizzle + Supabase).

| Module / Capability | Reuse Tier | Source Repo(s) | What We Pull vs. Adapt / Build |
|---|---|---|---|
| **1. Public Website** | Existing + Port | `lume-app`, `CHSF Platform`, `limicon-app` | Public pages already live in `app/routes/public/`. Add Turnstile Contact delivery and Admin on-page editing via BlockNote `site` pages. |
| **2. Auth, Account Claiming & Onboarding** | Direct Reuse + UX Port | `limicon-app`, `stewards-platform-staging`, `is-app` | Direct reuse of `limicon-app` `@supabase/ssr` Magic Link/Google OAuth, Hyperdrive `db()`, and middleware. Port WEAll's `activate` Claim Account UX for `user_archive` and `is-app` invite URLs + hints. |
| **3. Legacy SQL, SumApp & Media Migration** | Build from Scratch | — | Custom idempotent importers for legacy Lume SQL (~900 members, forum threads, intros, events, resources), 3-year SumApp graph, and ~300 GB Dropbox + ~29 GB Google Drive batch media transfer to Bunny Stream & R2. |
| **4. Profiles, Survey Builder & Preferences** | TS/UI Port + Reuse | `CHSF Platform`, `limicon-app` | Port CHSF's schema-driven `survey_questions` / `survey_options` / `profile_answers` + inline Admin question editor + org affiliation UI; reuse `limicon-app` privacy toggles. |
| **5. Directory, Network Map & Matching** | Direct TS/SVG Port | `CHSF Platform` | Port `network-map-layout.ts`, `network-map-config.ts`, `connections.ts`, `region-aliases.ts`, and `matching.ts` (`d3-force` golden-angle spiral, Louvain clustering, backbone filter, ambient float, inline SVG). Add Alumni & Org filter toggles. |
| **6. Dashboard & Community Feed** | UX Port + New | `stewards-platform-staging` | Port WEAll's Bento dashboard shell; build the Recent arrivals panel, Admin-pinned pulse questions, community wall/polls, and Phase 4 Smart Query Bar. |
| **7. Desire Map (Wishing Canvas)** | Build from Scratch | *(data cues: `is-app` Wishes)* | Spatial pan/zoom sticky-note whiteboard: `+1` scaling, drag-to-connect arrows, expand comments drawer, cluster-to-Salon/Circle promotion, and Circle Whiteboard Mode. |
| **8. Circles, Circles Map & Widget Editor** | React/TS Port + UX Port | `CHSF Platform`, `stewards-platform-staging` | Port WEAll's Circles Map (`sociocracy`) + Guided Circle Setup Wizard, paired with CHSF's BlockNote (**MPL-2.0 core only**, custom `columns`/`column` blocks, 30s locks, `page_versions`) and live Circle widgets. |
| **9. Messaging, Group Chats & Forum** | Direct Reuse + New | `limicon-app` | Direct reuse of `limicon-app` `chats.server.ts` (1:1 DMs private from Admins + group/circle chats + reactions); add threaded Forum supporting migrated posts and Whiteboard Mode. |
| **10. Calendar, Salons & Events** | Direct Reuse + Port | `limicon-app`, `CHSF Platform` | Reuse `limicon-app` 3-view timezone-aware calendar, RSVPs, My Schedule, and ICS feeds (`calendar.ts`, `ics.ts`); add open member event creation and Cross-Posted / External Event flag. |
| **11. Sociocratic Meeting Agendas & Decisions** | Schema Port + New | `stewards-platform-staging` | Port Circle `decisions` model (proposer, consent, questions/objections, review date); build collaborative meeting agenda/minutes workspace with inline `/decision` block, resurfacing alerts, and Action Items. |
| **12. Bunny Video, Transcripts & Podcasts** | Architecture Port + New | `is-app` (`design-video.md`) | Adopt `is-app` TUS browser upload + Bunny webhook + signed embed/CDN token pattern. Build built-in auto-transcription cue ingestion, click-to-seek transcript viewer, spoken search, and dual Public/Private Podcast RSS feeds. |
| **13. Learning Commons & Updates** | Schema Port + New | `stewards-platform-staging`, `CHSF Platform` | Port Commons card model + Circle/tag filtering; add Postgres `tsvector` full-text search (Phase 3) and `pgvector` semantic pattern synthesis (Phase 4). |
| **14. Admin Console & Postmark Email** | Direct Reuse + UX Port | `limicon-app`, `stewards-platform-staging` | Direct reuse of `limicon-app` Postmark multi-stream API + suppression webhook; port WEAll's Segment Campaign Composer (`email_campaigns`) and Admin-only Shared Inbound Inbox (Phase 4). |
| **15. Membership Contributions & Payments** | Deferred Schema | `limicon-app` | Hidden completely during Phases 1–3 (1-year complimentary relaunch terms); provider-agnostic `membership_periods` schema ready for Phase 4 checkout rollout. |

---

## 4. Detailed Feature Specifications

### 4.1 Public Website (`PUB`)

- **PUB-1 Public pages:** Serves `Home`, `About`, `Board Members` (with individual bio routes), `Join Us`, and `Contact` inside the shared public header/footer layout, expanding in Phase 3 to showcase public Salon recordings and the Public Podcast directory.
- **PUB-2 Search-engine gating:** Sends `X-Robots-Tag: noindex, nofollow` on every hostname except `lumenetwork.org` and `www.lumenetwork.org` (`app/lib/search-indexing.ts`) so staging and `workers.dev` deployments never appear in search results.
- **PUB-3 Contact form:** Protected by Cloudflare Turnstile and per-IP Worker rate limiting (`checkSubmission` pattern), delivering inquiries via Postmark to Lume's official contact address and logging into the Admin Shared Inbox once enabled.
- **PUB-4 Entry routing:** The header `Sign in` / `Dashboard` action routes signed-out visitors to sign-in / claim-account and signed-in active members directly to `/dashboard`.
- **PUB-5 Admin site editing:** Admins edit public page copy and board bios in-place using the shared BlockNote section editor with version snapshots, eliminating code deploys for routine copy updates.

### 4.2 Authentication, Account Claiming & Onboarding (`AUTH`, `ONB`)

- **AUTH-1 Passwordless sign-in:** Supports Email **Magic Link** (with 6-digit OTP code fallback for cross-browser opens) and **Google OAuth** via `@supabase/ssr`. Sessions persist for at least 30 days via HTTP-only `SameSite=Lax` cookies.
- **AUTH-2 Returning member account claiming:**
  - Any email entered on sign-in (or returned by Google OAuth) is matched case-insensitively against `user_archive`.
  - After email ownership is verified, matched returning members enter a warm **"Welcome back to Lume"** claim flow pre-populated with their legacy name, photo, bio, location, and historical connections to review and confirm.
  - Claiming **auto-activates** the account immediately (no admin approval delay) and links `user_archive.claimed_by_user_id` to the new `profiles` row, transferring attribution for migrated forum posts, resources, and SumApp connections.
- **AUTH-3 Member invite links:**
  - Any active member can generate unique, expiring invite URLs (`/join?invite=<code>`) with an optional personal note and optional pre-seeded connection strength hint (`is-app` pattern).
  - New visitors signing up through a valid invite URL **auto-activate immediately** upon completing onboarding and automatically record the inviter link.
- **AUTH-4 Cold public applications & approval queue:**
  - Visitors signing up through `/sign-up` without an invite code or `user_archive` match create an account with `status = 'pending'`, see a clear pending-review screen, and enter the **Admin Approval Queue**.
  - Admins receive notifications of pending applications and approve or decline in one click; approval triggers a Postmark welcome email and unlocks member routes.
- **AUTH-5 Account deactivation:** Members can self-deactivate (*"Deactivate my account"*, preserving historical records and anonymizing/hiding live presence); only Admins can reactivate a deactivated account.
- **AUTH-6 Sociocratic role permissions:** Role assignments (`member`, `circle_lead`, `admin`) live in `user_roles` with an immutable `role_audit_log` recording actor, target, action, and required reason on every role removal.
- **ONB-1 Resumable multi-step flow:**
  1. Profile (pre-filled for claimed `user_archive` accounts). The Adult-Development Survey isn't part of onboarding; members answer it in profile settings.
  2. Member Introduction (writes an introductory paragraph and auto-posts a thread to the **Member Introductions** forum category).
  3. Optional lightweight welcome tour pointing to the Directory, Network Map, Desire Map, and Circles.
- **ONB-2 Zero payment friction at launch:** Onboarding contains **no** payment step, tier selector, or PayPal/Stripe messaging (the legacy PayPal placeholder on `/sign-up` is removed). Every activated member receives a complimentary 1-year active membership term.

### 4.3 Legacy Data & Media Migration (`MIG`)

- **MIG-1 Full legacy SQL export ingestion:** Idempotent migration scripts ingest all historical Lume entities from the legacy SQL export:
  - Roughly **900 historical members** into `user_archive` (name, email, bio, location, avatar URL, legacy member ID, join/expiration dates).
  - Historical **forum categories, threads, posts, and Member Introductions** into `forum_topics` / `forum_posts`, preserving original timestamps and attaching `archived_author_id` until the author claims their account.
  - Historical **events and shared resources** into `events` / `commons_resources` with preserved metadata.
- **MIG-2 Archive privacy boundary:** `user_archive` email addresses, street addresses, and raw private contact records are accessible **only** to Admins. Unclaimed records never appear in the Member Directory.
- **MIG-3 SumApp relationship graph import:** Imports 3 years of historical SumApp network-mapping edges and survey metadata into `connections` (linking `source_archive_id` / `target_archive_id` or claimed `profile_id`), so the Network Map opens pre-populated on day one.
- **MIG-4 Dropbox (~300 GB) & Google Drive (~29 GB) media transfer:** Batch migration scripts pull ~300 GB of Salon/call videos from Dropbox (and video assets from Google Drive) into **Bunny Stream** (triggering transcoding and automated transcription, linked to historical events/Commons items) and ~29 GB of PDFs, slides, audio, and profile photos into **Cloudflare R2**, allowing Lume to cancel paid Dropbox storage.
- **MIG-5 Re-runnable mapping safety:** Migration scripts record external legacy IDs (`legacy_source`, `legacy_id`) so re-runs update cleanly without creating duplicate users, posts, edges, or media assets.

### 4.4 Member Profiles, Admin-Editable Survey & Preferences (`PRO`)

- **PRO-1 Core identity & private compliance address:**
  - Public-to-members fields: `display_name` (first & last name), uploaded avatar (cropped/resized to R2), short card bio (<=200 chars), extended bio / introduction, city/region/country, IANA time zone, and optional "How to reach me" links (website, LinkedIn, Mastodon, email if opted-in).
  - Strictly private fields: mailing address (`address_line1`, `address_line2`, `city`, `state`, `postcode`, `country`), clearly labeled as private and stored only for US 501(c)(3) charity records and Admin export.
- **PRO-2 Organization affiliations:** Searchable multi-add affiliation picker (`profile_organizations`) recording organization and role/relationship, plus an inline *"Add Organization"* dialog (name, logo upload, website, short description).
- **PRO-3 Schema-driven Adult-Development Survey (`CHSF` port):**
  - Onboarding and Profile Edit share a single schema renderer backed by `survey_questions` and `survey_options`.
  - Supports single-select, multi-select checkboxes, `"Other - Describe below"` conditional text fields, short text, and long text.
  - Initial seeded questions:
    1. **Practices & Modalities** (multi-select + Other: developmental coaching, executive/leadership development, facilitation, somatic/embodied practice, organizational transformation, research/academia, developmental assessment/scoring).
    2. **Theoretical Lineages & Lenses** (multi-select + Other: Constructive-Developmental / Kegan, Ego Development / Loevinger / Cook-Greuter / STAGES, Action Inquiry / Torbert, Lectica / Fischer, Integral, Adult Learning, Complexity / Cynefin, Sociocracy).
    3. **Current Growing Edge / Inquiry** (long text: *What question or practice is most alive for you right now?*).
    4. **Skills & Offerings** (multi-select + Other).
    5. **Areas to Collaborate / Seeking** (multi-select + Other: research collaboration, co-writing, practice pods, local chapter, peer supervision).
  - Compatible with legacy SumApp survey fields for optional backfill.
- **PRO-4 Inline Admin question builder:** Admins edit question labels, helper text, options, ordering, and visibility (`hidden`) directly from the Profile/Onboarding form via an inline **Edit** mode; renaming an option safely remaps existing stored answers, and custom questions store responses in `profile_answers`.
- **PRO-5 Profile tabs:** Viewing `/members/:id` displays tabs for **About** (hiding empty sections), **Circles & Activity**, and **Desires / Wishes**.
- **PRO-6 Privacy & communication preferences:** Members control directory visibility (default on), allowing 1:1 DMs (default on), showing recent activity on profile (default on), and opt-in toggles per Postmark email stream (`notifications`, `updates`, `newsletters`).

### 4.5 Directory, Network Map & Member Matching (`DIR`, `NET`, `MAT`)

- **DIR-1 Active-member Directory:** Grid of active, claimed, non-hidden member cards showing avatar, name, location, short bio, Circles, and key lineage/practice tags. Unclaimed `user_archive` rows are excluded.
- **DIR-2 Search, filters & Organization toggle:** Instant search across name, bio, location (with `region-aliases.ts` smart regional expansion), Circle membership, and survey tags, plus a filter toggle to browse affiliated **Organizations** and their linked members.
- **DIR-3 Detail drawer & quick actions:** Clicking any card opens a detail modal/drawer (sign-in email never shown unless listed in "How to reach me") with 1-click **Send Message** and **Log / Update Connection**.
- **DIR-4 Graceful fallbacks:** Empty bio/survey fields are omitted cleanly; missing avatars fall back to styled initials.
- **NET-1 Force-directed SVG Network Map (`CHSF` port):**
  - Inline SVG graph powered by `d3-force` (`network-map-layout.ts` & `network-map-config.ts`): golden-angle spiral initial layout, radial fan-out for degree-1 leaves, outer "asteroid belt" for isolated nodes, top-K (`K=4`) backbone edge filtering, high-degree hub exclusion during physics with post-settle neighbor-centroid placement, Louvain community clustering, weighted spring physics across strengths 1–4, and deterministic sinusoidal ambient float.
  - Supports pan/zoom, drag-to-pin/reheat, and clicking any node to inspect connections and open its profile drawer.
- **NET-2 Time/depth connection logging:** Members log or update directed/mutual connections with a 1–4 strength scale (*1: Met once or twice / peripheral*, *2: Connect a few times a year*, *3: Collaborate or talk monthly*, *4: Close ongoing collaborator / peer*) and free-text *"How are we connected?"* context, previewed live with matching stroke thickness before saving.
- **NET-3 Pre-populated SumApp history:** Renders imported 3-year SumApp connections automatically so returning members see their historical relational fabric immediately.
- **NET-4 Alumni / Past Members layer toggle:** A filter toggle (**Show Alumni / Past Members**) lets viewers optionally overlay unclaimed historical `user_archive` nodes that hold imported connections—styled with a distinct muted halo and showing name/historical edge context only (never private contact info).
- **NET-5 Optional Organization nodes toggle:** A filter toggle (**Show Organizations**) activates Organization nodes on the map alongside person-to-organization edges.
- **NET-6 Tag, Circle & place filtering:** Filter/highlight nodes by survey tags (e.g., *STAGES*, *Action Inquiry*), Circle, or geographic region.
- **MAT-1 Deterministic peer matching (`CHSF` port):** Computes ranked affinity scores across shared lineages, complementary offers/seeking tags, and Circle overlaps, surfacing *"Peers exploring similar inquiries"* and *"Potential collaborators"* on Connect and Dashboard.
- **MAT-2 Semantic match enrichment (Phase 4):** Combines profile essays, Desire Map entries, and Commons contributions via `pgvector` similarity for richer discovery.

### 4.6 Dashboard & Blended Community Feed (`DSH`)

- **DSH-1 Bento Dashboard (`/dashboard`):** Modular home view displaying Upcoming Salons/Events (in the viewer's local time zone), My Circles, Recent Learning Commons resources, Unread Messages, and Assigned Action Items.
- **DSH-2 Recent arrivals:** A panel under the dashboard's welcome that gives members a sense of who is showing up. It lists the 6 members who most recently finished the welcome steps or had their application approved (3 on phones), new and returning alike, each with their photo or initials, arrival date, location and short bio, linked to their profile. The date drops off after two weeks, so a quiet stretch still shows people. Members who turned off "show in directory" are left out.
- **DSH-3 Admin-pinned pulse questions:** Admins can pin up to 3 community questions at the top of the feed (e.g., *"What themes would you love in our next 5 salons?"*). Answering a pinned question collapses it for that member while revealing collective responses.
- **DSH-4 Community wall & inline polls:** A unified community feed for brief reflections, salon feelers, and lightweight polls alongside notifications.
- **DSH-5 Smart Community Query Bar (Phase 4):** Text and voice-input prompt box mediating natural-language queries over directory profiles, wishes, and Commons transcripts (e.g., *"Show me members who joined in the last year working with developmental coaching"* or *"Drop a desire onto the wall"*).

### 4.7 Desire Map — Spatial Wishing & Salon Incubation (`DES`)

- **DES-1 Visual sticky-note canvas (`/desires`):** Interactive pan/zoom whiteboard where members post wishes, curiosities, and desired Lume offerings or Salon topics as sticky notes (title, brief description, optional category/color). Designed to surface collective energy visually rather than as a linear reply thread.
- **DES-2 One-click `+1` resonance & visual scaling:** Members click **"I want this too (`+1`)"** on any sticky note; card size and visual prominence scale proportionally with `+1` count so high-energy desires stand out at a glance.
- **DES-3 Drag-to-connect arrows:** Any member can draw labeled or unlabeled connection arrows between related sticky notes (`desire_links`) to surface emergent topic clusters.
- **DES-4 Detail drawer & comments:** Clicking a sticky note expands a side drawer showing the author, `+1` supporters, linked desires, status (`open | scheduled | circle_formed | archived`), and optional clarifying comments.
- **DES-5 Desire-to-Salon / Circle promotion:** Any member, Circle Lead, or Admin can select one or several linked desires and click **"Schedule a Salon / Event"** or **"Start a Circle,"** pre-filling the creation form, linking the resulting event/circle back to the wishes, and notifying everyone who `+1`'d them.
- **DES-6 Reusable Whiteboard Mode:** The spatial canvas embeds as a Circle `desire_wall` widget or activates as a **Whiteboard Mode** on any Forum topic around a custom host question.

### 4.8 Circles, Circles Map & BlockNote Widget Zones (`CIR`, `BLK`)

- **CIR-1 Flexible sociocratic containers:** Circles unify governance circles, practice groups, research groups, inquiry pods, and regional/local chapters. Launch seeds a top-level **General Circle** (plus initial stewardship/foundational sub-circles as configured by Admins).
- **CIR-2 Open member creation:** Any active member can create a new Circle immediately without an approval bottleneck, becoming its initial Circle Lead (and able to add co-leads).
- **CIR-3 Guided Circle Setup Wizard (`WEAll` port):** Step-by-step setup flow configuring:
  1. Name, purpose/aim, and header image.
  2. Parent Circle (defaults under General Circle or standalone).
  3. **Membership policy:** *Auto-join in one click* vs. *Request to join (Circle Lead approves)*.
  4. **Group chat / forum visibility:** *Visible to all Lume members* vs. *Circle members only*.
  5. **Starter widgets:** Pick which blocks (`members`, `resources`, `events`, `decisions`, `meetings`, `group_chat`, `desire_wall`, `join`) populate the default Circle homepage.
- **CIR-4 Circles Map (`/circles/map`):** Interactive sociocratic hierarchy/bubble view showing General Circle, nested sub-circles, Circle Leads, member counts, and join status alongside a filterable card list.
- **BLK-1 In-page BlockNote editor (`CHSF` port):**
  - View mode renders validated `content_json` (`schema_version`) cleanly in server-rendered React components without loading editor bundles.
  - Clicking **Edit** (`?edit=1`, restricted to Circle Leads and Admins) mounts **BlockNote (MPL-2.0 core packages only—never GPL-3.0 or paid `@blocknote/xl-*` packages)** inside the exact same CSS shell.
- **BLK-2 Supported block catalog:**
  - Text family (with full 56-pair Turn-Into conversion): `paragraph`, `heading` (1–3), `bulleted_list_item`, `numbered_list_item`, `check_list_item`, `toggle_list_item`, `quote`, `callout`.
  - Media & layout: `hero`, custom `columns` / `column` (2–4 columns), `divider`, `image` (R2 `/media/*`), `photo_grid`, `links`, and allowlisted `embed` (`www.youtube.com`, `www.youtube-nocookie.com`, `player.vimeo.com`, Bunny Stream player origin).
  - Live widgets: `members`, `resources`, `events`, `decisions`, `meetings`, `group_chat`, `desire_wall`, `join`.
- **BLK-3 Concurrency locks (`page_locks`):** Entering Edit mode acquires a lease refreshed by 30-second heartbeats; if another editor holds an active lock, viewers see a read-only banner naming the holder, with Admin lock takeover available.
- **BLK-4 Versioning (`page_versions`):** Debounced autosave plus explicit *Done* writes immutable version snapshots with 1-click preview and restore.

### 4.9 Messaging, Group Chats & Forum (`MSG`)

- **MSG-1 1:1 Direct Messaging (`limicon-app` port):** Real-time/near-real-time private 1:1 conversations between active members who allow DMs, with unread badges in navigation and optional Postmark offline email notifications. **Strict privacy:** 1:1 DMs are visible exclusively to participants—never exposed in `/admin`.
- **MSG-2 Group & Circle chats:** Members can start multi-person group chats or participate in per-Circle chat channels (enforcing each Circle's Lume-wide vs. Circle-members-only visibility setting), with replies, `@mentions`, and emoji reactions.
- **MSG-3 Threaded Community Forum:** Asynchronous discussions (including the **Member Introductions** stream and all **migrated legacy Lume forum categories and threads**), scoped globally or to a Circle, with optional **Whiteboard Mode** (`DES-6`) per topic.
- **MSG-4 Moderation & safety:** Members can report public/forum posts against Lume's Code of Conduct; Admins review reports in `/admin` and can mute or deactivate accounts with logged reasons.

### 4.10 Calendar, Salons & Events (`CAL`)

- **CAL-1 Multi-view timezone-aware calendar (`limicon-app` port):** Month and Chronological List views (remembering each viewer's last view). All times store UTC `timestamptz` plus event IANA timezone and render in the viewer's local timezone with accurate DST handling.
- **CAL-2 Open member event creation:** Any active member can create and edit events (title, description, category: *Salon*, *Monthly Call*, *Circle Meeting*, *Local Chapter*, *In-Person Gathering*, *External*, Circle tag, co-hosts, video link or physical venue).
- **CAL-3 Cross-posted / External Event flag:** A dedicated checkbox (*"Cross-posted / External Event — not an official Lume event"*) applies a distinct badge/card style so external community offerings stay clearly distinguished from Lume-hosted events.
- **CAL-4 RSVPs & gated meeting links:** One-click RSVP/cancel, *My Schedule* personal list, and host attendee roster. Online meeting URLs display only to signed-in members/RSVPs.
- **CAL-5 Live ICS feeds & calendar add links:** Single-event Google/Apple/Outlook/ICS buttons plus subscribable live ICS feeds (All Lume Events, per-Circle feed, and per-member tokenized *My Schedule* feed).
- **CAL-6 Change notifications:** Postmark transactional emails automatically alert RSVPed members when an event changes date/time or is cancelled.
- **CAL-7 Post-event follow-up:** Completed events prompt hosts to upload recordings, slides, links, or transcripts straight into the Learning Commons.

### 4.11 Sociocratic Governance — Meeting Agendas, Decision Logs & Action Items (`GOV`)

- **GOV-1 Integrated meeting workspace:** Clicking any Circle or governance meeting opens a workspace with RSVPed/invited participants, a **Collaborative Agenda** (any member can propose items ahead of the call), and **Collaborative Minutes**.
- **GOV-2 Inline `/decision` tool:** Typing `/decision` (or clicking *+ Log Decision*) inside meeting notes inserts a structured sociocratic consent block recording:
  - Proposal summary & full text
  - Proposed by & Circle
  - Participants consenting
  - Clarifying questions & integrated objections
  - Status (`proposed | consented | superseded | archived`)
  - **Review / Resurface Date** (and optional video timestamp link)
- **GOV-3 Resurfacing Decision Logs:** Logged decisions automatically populate the Circle's `decisions` widget and a filterable network-wide Decision Log linked back to source minutes. Decisions reaching their **Review Date** surface automatically on the Circle Lead's dashboard and next meeting agenda.
- **GOV-4 Circle Meeting Log:** Chronological archive of all past agendas and minutes per Circle, replacing scattered Google Docs.
- **GOV-5 Topic / Issue tracking & Action Items:** Links recurring agenda topics across meetings and tracks lightweight action items (`title`, `assignee_id`, `circle_id`, `meeting_id`, `due_date`, `status`).

### 4.12 Video Library (Bunny Stream), Automated Transcripts & Dual Podcasts (`VID`, `POD`)

- **VID-1 Direct TUS upload & Bunny Stream transcoding (`is-app` architecture):** Hosts and Admins upload recordings directly from the browser to Bunny Stream via server-signed resumable **TUS** uploads (bypassing Worker request-size limits). Bunny transcodes adaptive HLS renditions and notifies `lume-app` via webhook when `status = 'ready'`.
- **VID-2 Signed playback & access scopes:** Each video carries visibility (`public`, `members_only`, or `circle_only`). Non-public playback uses short-lived server-signed Bunny embed and CDN tokens with MP4 download fallback disabled so shared links expire outside the app. Original uploads can optionally archive to Cloudflare R2 (~\$15/TB/month) as a cold backup and exit path.
- **VID-3 Automated transcription + optional override:** Enables **Bunny Stream's built-in automated transcription/captioning** by default on upload to keep operations simple and vendor-minimal, while letting hosts/admins upload or replace a `.vtt` or `.srt` transcript manually whenever higher accuracy is needed.
- **VID-4 Interactive timestamped transcript & click-to-seek:** `.vtt`/`.srt` cues parse into `video_transcript_segments` (`video_id`, `start_ms`, `end_ms`, `speaker`, `text`, `search_vector`). On the watch page, active lines highlight during playback, and **clicking any transcript segment immediately seeks and plays the video at that timestamp**.
- **VID-5 Spoken-word search across archive:** Searching the Learning Commons queries all transcript segments and returns matching quotes with 1-click deep links (`?t=<seconds>`) into the exact video moment.
- **POD-1 Two-part Salon workflow:** Supports Lume's Salon format where **Part 1** is recorded as an open **Public Good** and **Part 2** continues as a **Members-Only** inquiry after public recording stops.
- **POD-2 Public Podcast RSS feed (`/podcast.xml`):** Standards-compliant RSS 2.0 + iTunes feed backed by R2 audio enclosures, openly subscribable in Apple Podcasts, Spotify, Overcast, and indexable by search engines and AI systems.
- **POD-3 Private Members Podcast RSS feed (`/podcast/<member-feed-token>.xml`):** Unique, high-entropy, revocable per-member token feed delivering members-only Part 2 audio and internal call recordings with token-checked enclosure URLs (automatically invalidated if membership deactivates).
- **POD-4 Episode management:** Hosts/Admins publish audio episodes alongside or extracted from Bunny recordings with show notes, guest credits, and visibility scope.

### 4.13 Learning Commons, Updates & AI Knowledge Discovery (`COM`)

- **COM-1 Unified Knowledge Repository (`/commons`):** Central library aggregating member-submitted links, uploaded documents/PDFs/slides (stored in R2), Salon videos & transcripts, Circle public guides, **Updates / Newsletters / Storytelling** posts, and migrated legacy Lume resources.
- **COM-2 Event-to-Commons capture:** Post-event resource and transcript uploads on any Calendar event automatically populate `/commons` tagged with the Circle, hosts, and date.
- **COM-3 Multi-axis filtering:** Filter by resource type, Circle, adult-development lineage/topic tag, visibility (`public` vs. `members_only`), and contributor.
- **COM-4 Full-text search (Phase 3):** Postgres `tsvector` search across resource titles, markdown bodies, video transcript segments, and public Circle docs with highlighted snippets.
- **COM-5 AI pattern synthesis & vector search (Phase 4):** `pgvector` embeddings over transcripts, resources, and desires powering cited synthesis answers (surfacing patterns across Salons with direct links to people, documents, and video timestamps).

### 4.14 Admin Console & Postmark Email Suite (`ADM`, `EML`)

- **ADM-1 Applications & member onboarding queue:** Review cold public applications, inspect answers, and approve/decline in one click with automated Postmark notification.
- **ADM-2 People & `user_archive` manager:** Search across active members and all ~900 `user_archive` rows, send or batch-trigger account-claim invitations, edit sociocratic roles (with audit log), deactivate/reactivate accounts, and export CSVs.
- **ADM-3 Schema & content controls:** Links into the inline Profile Survey builder, public/Circle page version histories, lock takeover controls, and Code of Conduct moderation reports.
- **ADM-4 Platform analytics:** Tracks archive claim conversion, active monthly members, Circle engagement, event RSVPs, Desire Map momentum, and Learning Commons / video views.
- **EML-1 Postmark multi-stream setup (`limicon-app` port):** Single Postmark server on verified `lumenetwork.org` (DKIM + Return-Path CNAME in Cloudflare DNS alongside Google Workspace MX records from [`config-dns.md`](config-dns.md)), isolated across three streams:
  1. `outbound` (Transactional default — Supabase Auth SMTP sign-in email, plus claim links, approvals, event updates/cancellations and the Contact form)
  2. `notifications-stream` (Transactional opt-in — offline DMs, `@mentions`, desire-to-salon alerts, decision reviews)
  3. `broadcast` (Broadcast — newsletters, announcements, re-engagement blasts replacing Mailchimp)
- **EML-2 Suppression & unsubscribe sync:** Postmark Subscription Change webhook (Basic Auth verified, idempotent) updates member email preferences on opt-out/complaint/bounce and alerts Admins if a member's `outbound` stream suppresses.
- **EML-3 Segment campaign composer (`WEAll` port):** `/admin/email/campaigns` composes Mustachio/rich-text newsletters and blasts targeted by filter (*All active members*, *Circle X members*, *Unclaimed `user_archive` cohort*, *Memberships expiring within 14 days*), with test send, HTML preview, recipient-count confirmation (*"Are you sure you want to email N people?"*), batch throttling for older archive contacts, and delivery/bounce metrics.
- **EML-4 Admin-only Shared Email Inbox (Lower Priority, Phase 4):** Because Lume already operates active human mailboxes on Google Workspace, in-app email reading/replying is lower priority and strictly **Admin-only**. When enabled, forwarding `contact@lumenetwork.org` to a Postmark Inbound subdomain webhook threads conversations inside `/admin/email/inbox` and tracks which Admin replied.

### 4.15 Membership Contributions & Payments (`PAY` — Hidden at Launch)

- **PAY-1 Complimentary relaunch year:** Payment UI, contribution tiers, and payment-processor copy are completely hidden during Phases 1–3. Every claimed, invited, or approved member receives a complimentary 1-year `membership_periods` record (`kind = 'complimentary_relaunch'`).
- **PAY-2 Provider-agnostic schema:** Tracks `membership_periods` (`profile_id`, `starts_at`, `ends_at`, `tier`, `kind`, `external_payment_ref`) without locking into Stripe or PayPal until Lume finalizes its payment processor.
- **PAY-3 Phase 4 activation:** Enables configurable annual contribution tiers (e.g., Student, Standard, Benefactor), 100% scholarship/comp codes, automated 14-day pre-expiry Postmark reminders, and checkout webhook verification.

---

## 5. Database Domain Overview

All tables live in Supabase Postgres with UUID primary keys, UTC `timestamptz` timestamps, indexed foreign/filter columns, and Row-Level Security enabled with **zero policies** (server-only access via Hyperdrive).

| Domain | Core Tables |
|---|---|
| **Identity, Migration & Terms** | `profiles`, `user_archive`, `member_preferences`, `roles`, `user_roles`, `role_audit_log`, `applications`, `invites`, `invite_hints`, `membership_periods` |
| **Survey, Orgs & Graph** | `survey_questions`, `survey_options`, `profile_answers`, `organizations`, `profile_organizations`, `connections` |
| **Circles & BlockNote Pages** | `circles`, `circle_members`, `pages`, `page_versions`, `page_locks` |
| **Desires, Feed, Chat & Forum** | `desires`, `desire_votes`, `desire_links`, `community_questions`, `community_question_answers`, `chat_threads`, `chat_participants`, `chat_messages`, `forum_topics`, `forum_posts`, `reactions` |
| **Calendar & Governance** | `events`, `event_rsvps`, `meeting_notes`, `decisions`, `action_items` |
| **Video, Podcasts & Commons** | `videos`, `video_transcript_segments`, `podcast_episodes`, `member_podcast_tokens`, `commons_resources` |
| **Email & Operations** | `email_suppressions`, `email_campaigns`, `email_campaign_recipients`, `email_threads`, `email_messages` |

---

## 6. Four-Phase Delivery Roadmap

### Phase 1 — Re-Homing, Legacy Migration & Reconnection (MVP)
- **Scope:**
  - Core stack plumbing: Supabase Postgres + `ensure_rls` + Hyperdrive + `@supabase/ssr` + R2 `/media/<key>` + Turnstile + Postmark multi-stream client & webhooks.
  - Public website polish + Contact form + removal of placeholder PayPal copy.
  - Legacy SQL importer (`user_archive` ~900 rows, legacy forum/intros/events/resources) + 3-year SumApp relationship graph import.
  - 3-path Auth & Onboarding: Returning Member Account Claiming, Member Invite Links, Cold Application + Admin Approval Queue (no payment UI).
  - Schema-driven Profiles & Adult-Development Survey + inline Admin question editor + private address storage.
  - Friendly Active-Member Directory (with Org toggle) + CHSF Force-Directed Network Map (pre-populated SumApp edges + Alumni & Org toggles) + Member Matching v1.
  - Spatial Desire Map (`/desires` sticky notes, `+1` scaling, drag arrows, expand comments, schedule-to-event).
  - Timezone-aware Calendar & Events (open creation, Cross-Posted / External flag, RSVPs, ICS feeds) + Admin Console v1 + Postmark Broadcast Campaigns (retiring Mailchimp).
- **Exit Criteria:** Returning members claim accounts in under 2 minutes with historical connections intact, browse active peers on the Directory & Network Map, post/vote on the Desire Map, RSVP to Salons, and Admins send Postmark campaigns without Mailchimp.

### Phase 2 — Self-Organizing, Circles & Sociocratic Governance
- **Scope:**
  - Seeded General Circle + Open Guided Circle Setup Wizard + Circles Map.
  - CHSF BlockNote (**MPL-2.0 core**) Circle & Public Site Page Editor with custom columns, live widgets, 30-second locks, and version restore.
  - 1:1 Direct Messaging + Group & Circle Chats + Threaded Forum (surfacing migrated legacy threads + Whiteboard Mode).
  - Bento Dashboard + Blended Community Feed (Recent arrivals panel, Admin-pinned pulse questions, community wall & polls).
  - Sociocratic Meeting Workspace (collaborative agendas/minutes, inline `/decision` block, resurfacing Decision Logs, Circle Meeting Logs, Action Items).
- **Exit Criteria:** Any member can spin up a Circle with customized widgets, run a sociocratic meeting with consent decisions that resurface on their review date, and chat 1:1 or in Circles.

### Phase 3 — Living Knowledge Archive, Bunny Video, Transcripts & Podcasts
- **Scope:**
  - Central Learning Commons (`/commons`) + R2 uploads + Postgres `tsvector` full-text search across resources, docs, and transcripts.
  - Bunny Stream TUS upload pipeline + signed expiring playback + built-in automated transcription + interactive click-to-seek transcript viewer + spoken-word deep-link search.
  - Batch migration of ~300 GB Dropbox & ~29 GB Google Drive media into Bunny Stream & R2 (retiring paid Dropbox).
  - Two-part Salon workflow + Dual Public (`/podcast.xml`) and Private (`/podcast/<member-feed-token>.xml`) RSS Podcast feeds.
- **Exit Criteria:** Members watch gated Salon recordings with clickable synced transcripts, search across spoken conversations, subscribe to public or members-only podcasts, and Dropbox is retired.

### Phase 4 — Collective Intelligence, Shared Inbox & Financial Sustainability
- **Scope:**
  - AI Smart Community Query Bar + `pgvector` semantic search & pattern synthesis across Commons, transcripts, desires, and profiles.
  - Admin-only Shared Inbound Email Inbox (Google Workspace forwarder → Postmark Inbound Webhook).
  - Annual Membership Contributions & Payment Processor rollout (tiers, scholarship/comp codes, 14-day renewal reminders).
- **Exit Criteria:** Members query Lume's collective memory in natural language with timestamped citations, Admins triage inbound inquiries in-app if desired, and annual renewals operate smoothly past the complimentary relaunch year.
