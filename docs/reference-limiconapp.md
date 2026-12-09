# limicon-app — Project Reference

> **Purpose:** an overview of limicon-app, the Limicon festival's app. It runs on the stack lume-app uses (Cloudflare Workers and Supabase), so it's the first place to look when setting up a piece of that stack or borrowing a pattern. It's a map with pointers; open the limicon-app files it names for detail.
>
> **Repo:** https://github.com/limicon/limicon-app
> **Snapshot:** `main` at `4d65312`, 2026-12-07
> **Sources of truth in limicon-app:** `AGENTS.md`, `package.json`, `wrangler.jsonc`, `docs/Limicon Platform PRD.md`

## Tech stack

From `package.json` (Node `>=26`):

| Layer | Choice |
|-------|--------|
| Framework | React Router 8 in TypeScript, built with Vite through `@cloudflare/vite-plugin` |
| Hosting | One Cloudflare Worker, placed in `aws:us-east-1` next to the database |
| Database | Supabase Postgres, reached from the Worker through Hyperdrive (Supabase's session pooler) with the `postgres` driver; Supabase CLI migrations in `supabase/migrations/` |
| Sign-in | Supabase Auth through `@supabase/ssr`, session in cookies |
| File storage | Cloudflare R2, served by the app at `/media/<key>` |
| Styling | Tailwind CSS v4 |
| Validation | zod |
| Testing | Vitest, Playwright (Chromium) |

## Architecture

- **One data path.** Data access runs only in server code (`*.server.ts`, loaders, actions), through the request's `db()`. Every query checks the signed-in member's permissions itself. Row-level security is on for every table with no policies, and the Data API is off.
- **Thin routes.** Logic lives in small, side-effect-free modules in `app/lib/` with unit tests beside them; routes, middleware and entry files call them.
- **Middleware gates areas.** `app/middleware/services.server.ts` verifies the session on every request; route middleware such as `requireMembership` and `requireAdmin` gates each area.
- **Deploys.** Every push to `main` that passes CI applies new migrations with `supabase db push`, then deploys with `wrangler deploy`.

## Where to look in limicon-app

| Concern | Path |
|---------|------|
| Agent conventions | `AGENTS.md` |
| Worker, bindings and placement | `wrangler.jsonc`, `docs/config-cloudflare.md` |
| Hosted Supabase settings, pooling, Data API | `docs/config-supabase.md` |
| GitHub settings, rulesets, Dependabot | `docs/config-github.md`, `.github/` |
| CI and deploy | `.github/workflows/ci.yml`, `docs/process-deploy.md` |
| Local Supabase and dev server | `docs/process-local-development.md`, `supabase/config.toml` |
| Commit procedure | `docs/process-commit.md` |
| Security model and secrets | `docs/strategy-security.md` |
| Tests | `docs/strategy-testing.md`, `supabase/tests/`, `e2e/` |
| Open tabs after a deploy | `docs/strategy-deployment.md` |
| Stack choices and why | `docs/selection-hosting.md`, `docs/selection-database.md`, `docs/selection-frontend.md`, `docs/selection-email.md` |
| Decision log | `docs/devjournal.md` |
