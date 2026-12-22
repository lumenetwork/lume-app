# AGENTS.md

Guidance for AI coding agents working in this repository. Claude Code reads it through `CLAUDE.md`.

## Project

lume-app is Lume Network's public website (lumenetwork.org) and its members' app, in one codebase: React Router 8 in TypeScript, on Cloudflare Workers, with Supabase for Postgres, sign-in and storage. That's limicon-app's stack ([`docs/reference-limiconapp.md`](docs/reference-limiconapp.md)). The public pages keep the look of the WordPress site they replaced; behind sign-in is the members' app. In the app's words, people "sign in", never "log in".

## Documentation

- Project documentation lives in `docs/`.
- Doc files are mostly named `<type>-<name>.md`. The types are:
  - config: usage and configuration of external platforms, tools, or frameworks
  - feature: requirements, design and implementation of the app's features
  - process: guides for how to do development tasks
  - reference: descriptions of other codebases or sources that lume-app can take inspiration from
  - selection: comparisons of candidate platforms, services or frameworks for one part of the stack
  - strategy: more abstract or cross-cutting specifications
- When you add, rename or remove a doc, update the table of contents below. Keep the docs and this file in sync with changes.

### Docs table of contents

Each entry names the work that calls for reading the doc.

- [`devjournal.md`](docs/devjournal.md): catching up on significant code changes and architectural decisions, or adding an entry.
- [`config-backups.md`](docs/config-backups.md): setting up backups, or the Backblaze account, its bucket and keys, healthchecks.io, or the backup job's secrets and on/off switch.
- [`config-cloudflare.md`](docs/config-cloudflare.md): the Cloudflare account, its members and plan, the lumenetwork.org Custom Domains and the workers.dev address, Hyperdrive, R2, Turnstile, reading the Worker's logs, or the CI deploy token.
- [`config-dns.md`](docs/config-dns.md): lumenetwork.org's DNS records, email authentication (SPF, DKIM, DMARC), the move to Cloudflare, or reaching or restoring the old WordPress site.
- [`config-github.md`](docs/config-github.md): GitHub settings, branch protection, CI, Dependabot.
- [`config-postmark.md`](docs/config-postmark.md): the Postmark account that sends sign-in email, its plan and limits, or its sending domain.
- [`config-supabase.md`](docs/config-supabase.md): the Supabase organization and project, its members and region, the Free plan's limits, applying migrations to the hosted database, or changing its password.
- [`process-commit.md`](docs/process-commit.md): making a commit.
- [`process-deploy.md`](docs/process-deploy.md): how a push to `main` goes live, the secrets and settings deploys need, a failed deploy or rollback, or deploying by hand.
- [`process-restore.md`](docs/process-restore.md): getting lost data back from a backup, rebuilding the database, or practicing either.
- [`reference-iswebapp.md`](docs/reference-iswebapp.md): borrowing conventions, patterns or tooling from the IS Web App (`is-app`).
- [`reference-limiconapp.md`](docs/reference-limiconapp.md): borrowing stack setup, patterns or tooling from limicon-app, which runs on the same Cloudflare and Supabase stack.
- [`Lume Transformation Architecture.pdf`](docs/Lume%20Transformation%20Architecture.pdf): visual map of the platform's roles, modules, and flows.
- [`strategy-backups.md`](docs/strategy-backups.md): how the database and photos are backed up, and why; changing `scripts/backup/` or `backup.yml`; adding a database schema or R2 bucket; deleting photos or members' data.
- [`strategy-deployment.md`](docs/strategy-deployment.md): changing what a loader returns or what an action, form or `intent` accepts; or how open tabs learn of a new build: the build ID, `/version`, the new-version banner and resuming a navigation a deploy cut off.
- [`strategy-design-system.md`](docs/strategy-design-system.md): styling any page or component, and which pages use the design system and which keep lumenetwork.org's look; the brand's colour tokens, type, CSS components and wording rules.
- [`strategy-dev-plan.md`](docs/strategy-dev-plan.md): module-by-module build order, sibling file port map, migrations, and parallel agent workflow.
- [`strategy-prd.md`](docs/strategy-prd.md): product mission, feature specifications, component sourcing from sibling platforms, and delivery phases.
- [`strategy-security.md`](docs/strategy-security.md): adding a table, route, secret, webhook, upload or third-party grant; where secrets live; what's public; how dependency updates and security fixes arrive.
- [`strategy-testing.md`](docs/strategy-testing.md): deciding what kind of test to write, or how much of each.

## Writing

- Docs and code comments describe things as they are now and why they are shaped that way. Leave out past states, removed code, rejected alternatives and the conversation that produced them; git history keeps them. Tighten rationale comments rather than delete them.
- Commit and PR messages state the change and why it matters, without the path of discovery.
- Add a `docs/devjournal.md` entry for decisions teammates should know about.
- **AI attribution:**
  - Commits: a `Co-Authored-By:` trailer with the bare model name and version, no patch level or variant suffix such as "(1M context)".
  - No session links or session trailers anywhere, even when the agent's tooling supplies them.
  - PR bodies need no attribution footer added; the commit trailers cover them.
  - Issue bodies end with `🤖 Filed by <agent>`, and issue and PR comments with `🤖 Written by <agent>`, where `<agent>` is a link to the tool. For example: `🤖 Written by [Claude Code](https://claude.com/claude-code)`.

## Workflow

- Hold a dependency back with its group's `exclude-patterns` in `.github/dependabot.yml`, not a blanket `ignore`; remove the exclusion when its own PR goes green.

## Testing

- A flake is a bug: find and fix the root cause. A re-run is evidence for a diagnosis, never the fix.

## Production safety

- Local runs use local services; a live one takes a deliberate opt-in. After changing configuration, environment handling or build tools, check which services the app points at before running anything that submits forms or writes.
- Never read `.env.prod` or other files holding live secrets, even through a redacting pipe. Ask whether a key is set, or run the script that loads the file.
- Smoke-test a script only in a safe mode: `--dry-run`, a cleared credential variable (`API_TOKEN= node …`), or a deliberately bad target. A loaded credential turns a destructive default into a real prod write.
- Run prod data operations one command at a time: state what it writes, wait for an explicit go-ahead, inspect the result before the next step. After a safety block, only an explicit "run it" authorizes a retry.
