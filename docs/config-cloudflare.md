# Cloudflare

Where lume-app runs on Cloudflare, and who can manage it. limicon-app's `docs/config-cloudflare.md` covers the pieces lume-app will add as it's built, such as the deploy token ([`reference-limiconapp.md`](reference-limiconapp.md)).

## The account

| Piece | Value | Notes |
|---|---|---|
| Account | **Lume Network**, ID `4685bc02ce72ce8db09cb47e66d35b0f` | The ID isn't a secret. It will be pinned in `wrangler.jsonc` so deploys can't land in a personal account. |
| Owner | James's own Cloudflare login, as Super Administrator | Services that support multi-member accounts sit under members' own logins ([`strategy-security.md`](strategy-security.md) → Accounts). |
| Members | Naryan, as Administrator | Manage Account → Members. |
| Plan | Workers Free | Workers Paid ($5 a month) comes later, under Workers & Pages → Plans. Free allows 100,000 requests a day and 10 ms of CPU per request, and Hyperdrive 100,000 database queries a day (cached or not) and about 20 connections to the database per configuration. Past a daily limit, requests or queries fail until 00:00 UTC. |
| workers.dev subdomain | `lumenetwork` | Workers & Pages → **Your subdomain**. The app is at https://lume-app.lumenetwork.workers.dev. |
| Database connection | Hyperdrive configuration `lume-db`, ID `39adcfef0f744de0a4957970259655cc` | Reaches Supabase through its session pooler (`aws-2-us-east-1.pooler.supabase.com:5432`, user `postgres.qeqgrbrmwoumfsxzemjw`), since Hyperdrive can't reach the IPv6-only direct connection. Opens at most 20 connections, which must stay below the pooler's pool size of 30 ([`config-supabase.md`](config-supabase.md) → Connection pooling). Caching is off (the config's **Settings → Caching**), so every page sees current data, including a member's own change the moment after they make it. Holds the database password. |
| File storage | R2 bucket `lume-media`, Eastern North America, bound as `MEDIA` | Members' uploaded photos and files. Private: its r2.dev URL is off and it has no custom domain, so files reach visitors only through the app's `/media/<key>` route, which checks who may see each one. Local development uses a simulated bucket on disk. |

## The Worker

The app is one Worker, `lume-app`, configured in [`wrangler.jsonc`](../wrangler.jsonc), which pins the account ID, targets `aws:us-east-1` next to Supabase, and binds `HYPERDRIVE` (Supabase session pooler), `MEDIA` (R2 bucket `lume-media`), `FORM_LIMITER`, and `AUTH_LIMITER` with Workers Logs and Traces enabled. `npm run deploy` builds it and deploys with your own `npx wrangler login`, whose sign-in must include the Lume Network account.

Search engines may list only pages served at `lumenetwork.org` and `www.lumenetwork.org`. On every other address, such as workers.dev, version previews and local development, pages send `X-Robots-Tag: noindex, nofollow`, so a copy of the site is never listed beside the real one ([`app/lib/search-indexing.ts`](../app/lib/search-indexing.ts)). Google has to crawl a page to see `noindex`, so a `robots.txt` must not block these addresses.

The build uses `@cloudflare/vite-plugin` 1.x, the version Cloudflare's own React Router template installs. Version 2 replaces `wrangler.jsonc` with `cloudflare.config.ts` and the `cf` CLI; Dependabot proposes 2.x as its own pull request.

## Domain

lumenetwork.org is a Free-plan zone in the account, Active since 2026-12-14, with the domain registered at Dynadot. [`config-dns.md`](config-dns.md) has its records and nameservers.
