# Deploying

How changes reach the hosted app. [`config-cloudflare.md`](config-cloudflare.md) covers the Worker and its deploy token, and [`config-supabase.md`](config-supabase.md) the hosted database.

## Automatic deploys

Every push to `main` that passes CI goes live at https://lumenetwork.org and https://lume-app.lumenetwork.workers.dev. The CI workflow's **Migrate and deploy** job runs after the test jobs pass: it builds the app, applies the commit's new migrations to the hosted database with `supabase db push`, then uploads the build with `cf deploy`. The upload replaces the Worker's settings with `cloudflare.config.ts`, including any changed in the dashboard, and keeps its secrets and Custom Domains. Migrations aren't yet required to work with the code already live, so the schema and the code that needs it go out together, seconds apart.

CI runs for `main` go one at a time, in push order. A newer push replaces a run still waiting, and its deploy applies the skipped commits' migrations too. A run whose commit is no longer `main`'s latest skips its migrations and deploy, since the newer commit's run deploys it.

Once backups are switched on, a push that brings new migrations also backs up the database first, beside the tests, and doesn't deploy if that fails ([`strategy-backups.md`](strategy-backups.md)).

### What the deploys need

The first deploy went out on 2026-12-17. The job uses GitHub's `production` environment, with `CLOUDFLARE_API_TOKEN` and `SUPABASE_DB_URL` ([`config-github.md`](config-github.md) → Environments); both are set. The Worker also needs its secrets, set once with `npm run secret:put NAME` in your own terminal, which prompts for the value. `TURNSTILE_SECRET_KEY`, `POSTMARK_SERVER_TOKEN` and `POSTMARK_WEBHOOK_AUTH` are in place. `cloudflare.config.ts` declares each one, so a deploy fails if one is missing, and a deploy never changes their values. The public settings, such as `TURNSTILE_SITE_KEY` and `SUPABASE_PUBLISHABLE_KEY`, are in `cloudflare.config.ts` itself ([`config-cloudflare.md`](config-cloudflare.md) → Settings and modes).

Postmark's suppression webhook is in place on all three streams ([`config-postmark.md`](config-postmark.md)).

### Migration dates

`db push` won't apply a migration dated earlier than the newest one the hosted database has recorded. Before merging a pull request that adds a migration, update the branch from `main`. If `main` now has a newer migration, rename yours with a later timestamp, check it still works on top of the newer one, and run the tests again.

If an out-of-order migration reaches `main` anyway, its deploy fails at `db push`, before anything changes. Commit the migration renamed with a new timestamp; the next run applies it.

### When things go wrong

- **A failed deploy.** When the migrations applied but the deploy failed, the old code is serving the new schema. Fix the cause and re-run the job: `db push` skips migrations already applied. Re-run only the latest `main` run: an older run's deploy skips, and re-running it while a newer run waits cancels the newer one.
- **A setting changed in the dashboard went back.** CI deploys with `--force`, so `cloudflare.config.ts` wins; without it, `cf` would stop at the upload, after the migrations had run. Make the change in `cloudflare.config.ts`.
- **The `Before migrating` backup failed.** Re-run it. If Backblaze is down and the deploy can't wait, set the repository variable `BACKUPS_ENABLED` to `false`, re-run all jobs, then set it back to `true`.
- **Rolling back.** On the Worker's **Deployments** tab, open the three-dot menu beside the version to restore and select **Rollback**. It restores earlier code but not the earlier schema, so after a migration that breaks the old code, fix forward with a new commit.

`npx cf workers deployments list --worker lume-app`, or the Worker's **Deployments** tab, shows what's live.

## Deploying by hand

For when CI can't deploy. Nothing checks the commit first, so run the tests.

1. `npx cf auth login` once per computer, choosing the Lume Network account.
2. Check `git status`: the deploy builds the working tree, so uncommitted app changes, including another agent's in the same folder, would go live. Deploy from a tree that matches `origin/main`, apart from files outside `app/` such as tests and docs. When the folder holds other work, deploy from a clean copy instead: `git archive origin/main | tar -x -C <empty folder>`, with a link to this folder's `node_modules`.
3. Run `npx cf workers deployments list --worker lume-app` to see what's live. Deploy `origin/main`'s latest commit, never an older one: a deploy replaces the whole Worker, so an older commit takes away whatever someone else deployed since.
4. Apply any new migrations first ([`config-supabase.md`](config-supabase.md) → Changing the hosted database).
5. `npm run deploy` builds the app and uploads it. The new version serves immediately.
