# lume-app

The public website and members' app for [Lume Network](https://lumenetwork.org), built with React Router 8 on Cloudflare Workers and Supabase. Project documentation is in [`docs/`](docs/), indexed in [`AGENTS.md`](AGENTS.md).

## Development

Needs the Node version in [`.nvmrc`](.nvmrc).

```sh
npm install
npm run db:start   # start local Supabase in Docker and apply migrations
npm run db:stop    # stop local Supabase (keeps data)
npm run db:reset   # reset local Supabase and reapply migrations
npm run dev        # dev server with hot reload, at http://localhost:5173
npm run typecheck
npm test           # Vitest unit tests (and DB tests when local Supabase is running)
npm run test:unit  # pure unit tests only
npm run test:db    # Supabase RLS backstop tests (requires `npm run db:start`)
npm run test:e2e   # build and run Playwright tests against workerd
npm run preview    # production build, served locally by the Workers runtime
npm run deploy     # build and deploy to Cloudflare; needs `npx wrangler login`
npm run migrate:legacy-sql -- --sql path/to/dump.sql      # dry-run summary (pass --execute with DATABASE_URL to write)
npm run migrate:sumapp -- --members m.csv --edges e.csv   # dry-run summary (pass --execute with DATABASE_URL to write)
```
