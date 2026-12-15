# lume-app

The public website and members' app for [Lume Network](https://lumenetwork.org), built with React Router 8 on Cloudflare Workers and Supabase. Project documentation is in [`docs/`](docs/), indexed in [`AGENTS.md`](AGENTS.md).

## Development

Needs the Node version in [`.nvmrc`](.nvmrc).

```sh
npm install
npm run dev        # dev server with hot reload, at http://localhost:5173
npm run typecheck
npm test           # Vitest, once; `npm run test:watch` reruns on save
npm run preview    # production build, served locally by the Workers runtime
npm run deploy     # build and deploy to Cloudflare; needs `npx wrangler login`
```
