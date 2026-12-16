# devjournal - the lume-app team development journal

This journal keeps humans, and secondarily agents, up to date on significant code changes and architectural decisions.

Each entry: **Date** | **Author** | **Title**, followed by at most 360 characters of description, usually one sentence. Author is the person, plus `(with <agent>)` when an agent helped. Most recent first. When a rebase conflicts here, keep both entries, in date order, with their original dates.

---

## 2026-12-16 | James (with Opus 5.5) | Postmark sends sign-in email

Members' sign-in email will go through Postmark, as Supabase Auth's SMTP sender, on its Basic plan ($15 a month for 10,000 emails). lumenetwork.org is verified in Postmark, so the mail passes SPF and DKIM as lumenetwork.org (`docs/config-postmark.md`).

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
