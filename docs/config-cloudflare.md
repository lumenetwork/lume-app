# Cloudflare

Where lume-app runs on Cloudflare, and who can manage it.

## The account

| Piece | Value | Notes |
|---|---|---|
| Account | **Lume Network**, ID `4685bc02ce72ce8db09cb47e66d35b0f` | The ID isn't a secret. It's pinned in `cloudflare.config.ts` so deploys can't land in a personal account. |
| Owner | James's own Cloudflare login, as Super Administrator | Services that support multi-member accounts sit under members' own logins ([`strategy-security.md`](strategy-security.md) → Accounts). |
| Members | Naryan, as Administrator | Manage Account → Members. |
| Plan | Workers Free | Move to Workers Paid ($5 a month, Workers & Pages → Plans) when traffic nears Free's limits. Free allows 100,000 requests a day and 10 ms of CPU per request, and Hyperdrive 100,000 database queries a day (cached or not) and about 20 connections to the database per configuration. Past a daily limit, requests or queries fail until 00:00 UTC. |
| workers.dev subdomain | `lumenetwork` | Workers & Pages → **Your subdomain**. The app is also at https://lume-app.lumenetwork.workers.dev. Version URLs (`<version>-lume-app.lumenetwork.workers.dev`) are off ([`strategy-security.md`](strategy-security.md) → Reachable without signing in). |
| Database connection | Hyperdrive configuration `lume-db`, ID `39adcfef0f744de0a4957970259655cc` | Reaches Supabase through its session pooler (`aws-2-us-east-1.pooler.supabase.com:5432`, user `postgres.qeqgrbrmwoumfsxzemjw`), since Hyperdrive can't reach the IPv6-only direct connection. Opens at most 20 connections, which must stay below the pooler's pool size of 30 ([`config-supabase.md`](config-supabase.md) → Connection pooling). Caching is off (the config's **Settings → Caching**), so every page sees current data, including a member's own change the moment after they make it. Holds the database password. |
| File storage | R2 bucket `lume-media`, Eastern North America, bound as `MEDIA` | Members' uploaded photos and files. Private: its r2.dev URL is off and it has no custom domain, so files reach visitors only through the app's `/media/<key>` route, which checks who may see each one. Local development uses a simulated bucket on disk. |
| Bot check | Turnstile widget `lumenetwork.org (Spin)`, site key `0x4AAAAAAGzsOqT2VsVpNXaV`, Managed mode | Guards sign-in, sign-up, join and Contact. The site key is in `cloudflare.config.ts`; the secret is the Worker secret `TURNSTILE_SECRET_KEY`. Its hostnames are `lumenetwork.org`, `lume-app.lumenetwork.workers.dev`, `localhost` and `127.0.0.1` (Turnstile → the widget → Hostname management). The server accepts a token only if it was earned on the hostname the form was submitted to, so one earned on `localhost` fails on lumenetwork.org ([`app/lib/turnstile.server.ts`](../app/lib/turnstile.server.ts)). Local development uses Cloudflare's always-pass test keys from `.dev.vars`. |

## The Worker

The app is one Worker, `lume-app`, configured in [`cloudflare.config.ts`](../cloudflare.config.ts), which pins the account ID, targets `aws:us-east-1` next to Supabase, and binds `HYPERDRIVE` (Supabase session pooler), `MEDIA` (R2 bucket `lume-media`), `FORM_LIMITER`, and `AUTH_LIMITER` with Workers Logs and Traces enabled. CI deploys it on each push to `main` ([`process-deploy.md`](process-deploy.md)); `npm run deploy` deploys by hand with your own `npx cf auth login`, whose sign-in must include the Lume Network account.

Search engines may list only pages served at `lumenetwork.org` and `www.lumenetwork.org`. On every other address, such as workers.dev and local development, pages send `X-Robots-Tag: noindex, nofollow`, so a copy of the site is never listed beside the real one ([`app/lib/search-indexing.ts`](../app/lib/search-indexing.ts)). Google has to crawl a page to see `noindex`, so a `robots.txt` must not block these addresses.

Before the app sees a request, the Worker sends `www.lumenetwork.org` to `lumenetwork.org`, and the old WordPress site's addresses (such as `/login` and `/calls`) to their replacements ([`app/lib/redirects.ts`](../app/lib/redirects.ts)). Old sections whose content isn't imported yet redirect temporarily (302); when the forum or calls arrive at one of those addresses, remove its entry.

The build uses `@cloudflare/vite-plugin` 2.x, which writes to `.cloudflare/output/`, and the `cf` CLI deploys what it wrote. `cf` supports only the plugin's latest release, so update the two together.

### Settings and modes

`.dev.vars` can fill only the bindings `cloudflare.config.ts` declares as secrets; a text value there always wins. So the config declares each public setting, such as `SUPABASE_URL`, by build mode:

| Mode | Used by | Public settings come from |
|---|---|---|
| `hosted` | `npm run build:hosted`, `npm run deploy`, CI's deploy | The values in `cloudflare.config.ts` |
| `production` | `npm run build`, `npm run preview`, `npm run test:e2e` | `.dev.vars` |
| `development` | `npm run dev` | `.dev.vars` |

`production` is Vite's name for any optimized build; only `hosted` is for the live site. Every build runs on the machine you run it from.

- **Adding a public setting:** declare it with `setting(...)` and add it to `.dev.vars.example`. A plain `bindings.text(...)` would give local runs the live value.
- **Adding a secret:** save it with `npm run secret:put NAME`, declare it with `bindings.secret()`, and add it to `.dev.vars.example`. Save it first: a deploy fails while a declared secret is missing.
- **Keeping the two apart:** deploys refuse any build but a hosted one, only a hosted build is named `lume-app`, and `vite preview` refuses to serve one. The e2e suite won't start unless the app it's testing uses lume-app's local Supabase ([`e2e/global-setup.ts`](../e2e/global-setup.ts)).

`cf` commands that manage storage and other resources, such as `cf r2 objects delete`, act on the live account unless you add `--local`.

## Logs

Errors show up in Workers Logs (the Worker's **Logs** tab), and in the dev server's terminal locally. `handleError` in [`app/entry.server.tsx`](../app/entry.server.tsx) logs each server error as one event with its method, path and cause chain, through `describeError` ([`app/lib/log-error.ts`](../app/lib/log-error.ts)), which leaves out query text and parameters so members' data stays out of the logs. Error responses such as 404 and 405 are logged as warnings, and requests the visitor abandoned aren't logged. Every failed email send is logged too, as `email: "send failed"` with its stream, tag and status, even where the page carries on (`describeSendFailure` in [`app/lib/postmark.server.ts`](../app/lib/postmark.server.ts)); from Postmark's errors it keeps only the numeric error code, since the message can name recipients. Nothing alerts anyone: someone has to look.

Workers Logs keeps 7 days. `npx cf observability tail --worker lume-app` streams requests live. AI coding agents can query the stored logs through Cloudflare's API MCP server (`https://mcp.cloudflare.com/mcp`), signed in with your own Cloudflare login; the query endpoint needs the **Workers Observability Write** scope, since queries are POSTs.

## Deploy token

CI deploys with `CLOUDFLARE_API_TOKEN`, a secret in GitHub's `production` environment ([`config-github.md`](config-github.md) → Environments). It's an account-owned API token, `lume-app GitHub deploy` (**Manage Account → Account API Tokens**), from the **Edit Cloudflare Workers** template plus **Hyperdrive Read**, for the Lume Network account and all its zones, with no expiry and no IP filter. That's limicon-app's deploy token, whose template permissions cover Workers scripts and routes, KV, R2, Workers logs and account settings.

To replace it, create a new token, update the secret, then delete the old token.

## Domain

lumenetwork.org is a Free-plan zone in the account, Active since 2026-12-14, with the domain registered at Dynadot. [`config-dns.md`](config-dns.md) has its records and nameservers.

The app serves `lumenetwork.org` and `www.lumenetwork.org` as two Custom Domains of the `lume-app` Worker (Workers & Pages → `lume-app` → **Domains**). Each Custom Domain owns a proxied, read-only DNS record and a Cloudflare certificate covering `lumenetwork.org` and `*.lumenetwork.org`, which Cloudflare renews. A Custom Domain can't be added over records you manage yourself: delete the hostname's A, AAAA or CNAME records first. The Custom Domains are set in the dashboard, so `cloudflare.config.ts` has no `domains`; adding it makes each deploy replace the dashboard's domains with its own list, and turns the workers.dev address off unless `workersDev` is `true`. The zone's SSL mode is **Full**, and **Always Use HTTPS** (SSL/TLS → Edge Certificates) redirects plain-HTTP requests to HTTPS.
