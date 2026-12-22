# GitHub configuration

How lume-app is set up on GitHub, and what's still to decide. Org `lumenetwork` on GitHub, public repo `lume-app`, default branch `main`.

Status: current as of 2026-12-17. Candidates follow limicon-app's `docs/config-github.md` ([`reference-limiconapp.md`](reference-limiconapp.md)).

## Decisions

1. **Commit straight to `main`, or go through pull requests?** Decided for now: commits go straight to `main`, and the team will move to pull requests later. A push to `main` deploys to the live app within minutes once CI passes ([`process-deploy.md`](process-deploy.md)), so CI is the only check before a change goes live. Pull requests would let tests run, and someone review, before a change reaches `main`; committing straight to `main` is quicker, but a broken change lands first and gets fixed after. This decides how much of the next section applies.
2. **Track work in GitHub Issues, or somewhere else?** Still open. Issues and Projects are on. If work is tracked elsewhere, turning them off avoids a second to-do list nobody reads.

## Branch protection and pull requests

### Pull request settings

Settings → General → Pull Requests.

| Setting | Now | Candidate | Notes |
|---|---|---|---|
| Allow merge commits | on | on | Keeps each PR as one visible unit in `main`'s history. |
| Allow squash merging | off | off | Collapses a PR's commits into one. |
| Allow rebase merging | off | off | Replays the PR's commits onto `main` with no merge commit, so there's no record of where the PR started and ended. |
| Default merge commit title | "Merge pull request #N from …" | PR title | |
| Default merge commit message | PR title | PR description | Moves the PR body into `main`'s history. |
| Always suggest updating PR branches | off | on | Prompts the author when `main` has moved. |
| Automatically delete head branches | on | on | Deletes the remote branch after merge. |
| Allow auto-merge | off | off | Auto-merge waits only for *required* checks, so it's only safe once every check that matters is required. |

### Branch protection on `main`

`lume-app` has no rulesets. The candidate, if decision 1 lands on pull requests, is limicon-app's: a ruleset on the default branch that restricts deletions, blocks force pushes, requires a pull request with 0 approvals, requires code owner review for paths in `.github/CODEOWNERS`, and requires the CI jobs on an up-to-date branch, with repository admins able to bypass for pull requests only. Committing straight to `main` shrinks it to the first two rules.

## CI

`.github/workflows/ci.yml` runs on every push to `main` and every pull request: `changes` detects docs-only PRs (`scripts/is-docs-only.mjs`); `check` runs `npm ci`, `npm run typecheck`, `npx supabase db start`, `npm test` (including `supabase/tests/rls-backstop.test.ts`), `npm run build:hosted`, and a `cf deploy` dry run of that build; and `e2e` runs Playwright Chromium tests against the built `workerd` preview. On a push to `main` that passes both, `deploy` applies new migrations to the hosted database and deploys the Worker ([`process-deploy.md`](process-deploy.md)). A newer push to a pull request cancels the older run. Runs for pushes to `main` go one at a time, in push order; a newer push replaces a run still waiting.

### Environments

Settings → Environments. An environment's secrets reach only jobs that name it, and only from the branches it admits.

| Environment | Deployment branches | Secrets | Used by |
|---|---|---|---|
| `production` | `main` only | `CLOUDFLARE_API_TOKEN` ([`config-cloudflare.md`](config-cloudflare.md) → Deploy token), `SUPABASE_DB_URL` ([`config-supabase.md`](config-supabase.md) → Changing the database password) | CI's **Migrate and deploy** job |

The backup job will use a second environment, `backup`, once it's set up ([`config-backups.md`](config-backups.md)). The repository variable `BACKUPS_ENABLED` switches it on.

Adding a required reviewer would make each deploy wait for approval.

## Actions

Settings → Actions → General. These are set on the org and inherited by the repo.

| Setting | Now | Notes |
|---|---|---|
| Default `GITHUB_TOKEN` permissions | read | A workflow that needs more asks for it in its own `permissions:` block. |
| Allow GitHub Actions to create and approve PRs | on | Lets a workflow open PRs with `GITHUB_TOKEN`, such as a scheduled `npm audit fix` PR. A PR opened that way doesn't trigger other workflows, so its CI waits until someone clicks **Approve workflows to run**. |
| Require actions pinned to a full-length commit SHA | off | Guards against an action's tag being moved to different code, at the cost of every action reference being a SHA. |
| Fork PR workflow approval | all external contributors | Anyone who isn't an org member or repo collaborator needs a write-access user to approve each workflow run on their PR. |

## Security

`lume-app` uses the org's default security configuration, `lumenetwork-org-config-1` (org Settings → Advanced Security → Configurations), which matches limicon's. It's the default for all new repos and enforced, so repo admins can't switch its features off. Only an org owner or security manager can change which configuration a repo uses.

| Feature | Setting | Notes |
|---|---|---|
| Dependency graph, Dependabot alerts | on | Alerts on known-vulnerable dependencies. |
| Dependabot security updates | off | They skip Dependabot's `cooldown`, so they'd propose releases hours old ([`strategy-security.md`](strategy-security.md) → Dependencies). |
| Secret scanning and push protection | on | Push protection blocks a commit containing a recognized secret before it reaches GitHub. The org configuration also enables validity checks and non-provider patterns, but the repo reports both as disabled. |
| Private vulnerability reporting | on | Gives outside reporters a private channel on the Security tab. |
| Code scanning | CodeQL default setup, for JavaScript/TypeScript and GitHub Actions | Default setup needs no workflow file. On a pull request, its **CodeQL** check fails while the change adds an open alert; a false positive is dismissed on the alert (Security → Code scanning), which turns the check green. |

### Critical fast lane

A Dependabot rule on the repo (Settings → Advanced Security → Dependabot rules) opens a fix PR straight away for the alerts that can't wait for the quarantine. GitHub keeps rules only in its settings, with no file or API, so this table is their only record.

| Setting | Value |
|---|---|
| Name | Critical fast lane |
| Target alerts | `severity:critical scope:runtime` |
| Rules | Open a pull request to resolve alerts |
| State | Enabled |

A rule can open PRs only while Dependabot security updates are off; turning them on silently overrides it.

## Settings that should be kept in files

As much as possible, settings should live in the repo and be versioned with the code. `lume-app` has `SECURITY.md`, which points reporters to private vulnerability reporting, and `.github/dependabot.yml`, which proposes version updates weekly, groups npm minor and patch bumps and all Actions bumps, and waits 3 days after a release. It doesn't have these yet:

- `.github/CODEOWNERS`: the paths that need code owner review.
- `.github/PULL_REQUEST_TEMPLATE.md`: shapes the PR body, which becomes the merge commit message if the merge commit settings use the PR description.
