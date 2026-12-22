# lume-app

The public website and members' app for [Lume Network](https://lumenetwork.org), built with React Router 8 on Cloudflare Workers and Supabase. Project documentation is in [`docs/`](docs/), indexed in [`AGENTS.md`](AGENTS.md).

## Development

Needs the Node version in [`.nvmrc`](.nvmrc).

```sh
npm install
npm run db:start   # start local Supabase in Docker and apply migrations
npm run db:stop    # stop local Supabase (keeps data)
npm run db:reset   # reset local Supabase and reapply migrations
npm run db:seed    # add sample members, desires and events to local Supabase (local only)
npm run dev        # dev server with hot reload, at http://localhost:23800
npm run typecheck
npm test           # Vitest unit tests (and DB tests when local Supabase is running)
npm run test:unit  # pure unit tests only
npm run test:db    # Supabase RLS backstop tests (requires `npm run db:start`)
npm run test:e2e   # build and run Playwright tests against workerd
npm run preview    # optimized build with .dev.vars settings, served locally by the Workers runtime
npm run deploy     # deploy by hand, when CI can't; a push to main normally deploys (docs/process-deploy.md)
npm run backup:rehearse  # back up and restore made-up data in throwaway databases (needs Docker; about 2.5 minutes)
npm run migrate:legacy-wordpress -- --sql path/to/dump.sql  # old site's members and Gathering registrations: dry-run summary (pass --execute with DATABASE_URL to write)
npm run migrate:sumapp -- --members m.csv --edges e.csv   # dry-run summary (pass --execute with DATABASE_URL to write)
```

### Running the whole app locally

1. `npm run db:start`, then `npm run db:seed`.
2. Copy `.dev.vars.example` to `.dev.vars` and set `SUPABASE_PUBLISHABLE_KEY` to the publishable key `npx supabase status` prints. The example's Turnstile keys always pass, and with no `POSTMARK_SERVER_TOKEN` the app's own email is only recorded, not sent.
3. `npm run dev`, then sign in at http://localhost:23800/sign-in as `ada@example.org` (an Admin) or another account the seed script lists. Sign-in links arrive in Mailpit, at http://127.0.0.1:23884.
