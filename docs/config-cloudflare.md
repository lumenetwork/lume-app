# Cloudflare

Where lume-app runs on Cloudflare, and who can manage it. limicon-app's `docs/config-cloudflare.md` covers the pieces lume-app will add as it's built, such as the Worker's settings, Hyperdrive and the deploy token ([`reference-limiconapp.md`](reference-limiconapp.md)).

## The account

| Piece | Value | Notes |
|---|---|---|
| Account | **Lume Network**, ID `4685bc02ce72ce8db09cb47e66d35b0f` | The ID isn't a secret. It will be pinned in `wrangler.jsonc` so deploys can't land in a personal account. |
| Owner | James's own Cloudflare login, as Super Administrator | Services that support multi-member accounts sit under members' own logins ([`strategy-security.md`](strategy-security.md) → Accounts). |
| Members | Naryan, as Administrator | Manage Account → Members. |
| Plan | Workers Free | Workers Paid ($5 a month) comes later, under Workers & Pages → Plans. Free allows 100,000 requests a day and 10 ms of CPU per request. |
| workers.dev subdomain | `lumenetwork` | Workers & Pages → **Your subdomain**. The app will be at `lume-app.lumenetwork.workers.dev`. |

## Domain

lumenetwork.org is a Free-plan zone in the account, Pending until its nameservers move here after the registrar transfer to Dynadot. [`config-dns.md`](config-dns.md) has its records, its assigned nameservers and the plan.
