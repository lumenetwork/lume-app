# Cloudflare

Where lume-app runs on Cloudflare, and who can manage it. limicon-app's `docs/config-cloudflare.md` covers the pieces lume-app will add as it's built, such as the Worker's settings, Hyperdrive and the deploy token ([`reference-limiconapp.md`](reference-limiconapp.md)).

## The account

| Piece | Value | Notes |
|---|---|---|
| Account | **Lume Network**, ID `4685bc02ce72ce8db09cb47e66d35b0f` | The ID isn't a secret. It will be pinned in `wrangler.jsonc` so deploys can't land in a personal account. |
| Owner | James's own Cloudflare login, as Super Administrator | Services that support multi-member accounts sit under members' own logins ([`strategy-security.md`](strategy-security.md) → Accounts). |
| Members | Naryan, as Administrator | Manage Account → Members. |
| Plan | Workers Free | Workers Paid ($5 a month) comes later, under Workers & Pages → Plans. Free allows 100,000 requests a day and 10 ms of CPU per request. |
| workers.dev subdomain | `lumenetwork` | Workers & Pages → **Your subdomain**. The app is at https://lume-app.lumenetwork.workers.dev. |

## The Worker

The app is one Worker, `lume-app`, configured in [`wrangler.jsonc`](../wrangler.jsonc), which pins the account ID, targets `aws:us-east-1` next to Supabase, and binds `HYPERDRIVE` (Supabase session pooler), `MEDIA` (R2 bucket `lume-media`), `FORM_LIMITER`, and `AUTH_LIMITER` with Workers Logs and Traces enabled. `npm run deploy` builds it and deploys with your own `npx wrangler login`, whose sign-in must include the Lume Network account.

Search engines may list only pages served at `lumenetwork.org` and `www.lumenetwork.org`. On every other address, such as workers.dev, version previews and local development, pages send `X-Robots-Tag: noindex, nofollow`, so a copy of the site is never listed beside the real one ([`app/lib/search-indexing.ts`](../app/lib/search-indexing.ts)). Google has to crawl a page to see `noindex`, so a `robots.txt` must not block these addresses.

The build uses `@cloudflare/vite-plugin` 1.x, the version Cloudflare's own React Router template installs. Version 2 replaces `wrangler.jsonc` with `cloudflare.config.ts` and the `cf` CLI; Dependabot proposes 2.x as its own pull request.

## Domain

lumenetwork.org is a Free-plan zone in the account, Pending until its nameservers move here after the registrar transfer to Dynadot. [`config-dns.md`](config-dns.md) has its records, its assigned nameservers and the plan.
