# Backups

If a bad deploy scrambled the members' data, or someone broke into one of our accounts, how would we get everything back? This doc is the design. [`config-backups.md`](config-backups.md) is how to set it up, and [`process-restore.md`](process-restore.md) is what to do in an emergency.

**Status: built, not switched on.** It needs the accounts in [`config-backups.md`](config-backups.md) → Setting up.

## In short

Every night, a GitHub Actions job copies the database, encrypts the copy so only our two key holders can open it, and stores it with Backblaze, a separate company. New photos go there too. Then it restores the copy into a temporary database, to prove it works. If anything fails, or a night is missed, we get an email.

It also copies the database just before any deploy that changes its structure.

| | |
|---|---|
| The most we could lose | One day of changes |
| How far back we can go | Any of the last 90 days |
| Soonest anyone can erase a copy | 30 days after it's made |
| Cost | $0 at our size |

| If this happens | This saves us |
|---|---|
| A deploy damages the data | The copy made just before it |
| Someone deletes or overwrites something, and we notice later | An earlier night's copy |
| We lose the Supabase project or account | The latest copy, in a new project |
| Someone gets into Cloudflare and deletes the photos | The photos at Backblaze |
| Someone steals the backup job's passwords from GitHub | They can't open or erase the backups. They could read the live database. |

## How it works

[`backup.yml`](../.github/workflows/backup.yml) runs [`scripts/backup/backup.ts`](../scripts/backup/backup.ts):

1. **Copy the database:** `pg_dump`, as a user that can only read. Then encrypt it with [age](https://github.com/FiloSottile/age) and upload it to `database/`. Only after that, check it: is it readable, is it over 20% smaller than the last one, and does the database hold anything backups don't cover?
2. **Mirror the photos** to `media/`. First, check that every file listed in `media_objects` is still in R2. If one is gone, the app didn't delete it, so stop and fail. A photo the app did delete is hidden at Backblaze, then erased 90 days later.
3. **Restore the copy** into a temporary database, and check that every table has all its rows. This is the same code a real restore uses.
4. **Report** to healthchecks.io.

Before a deploy, CI runs only step 1, and only if there are new migrations. It runs beside the tests. If it fails, the deploy stops, so while Backblaze is down these deploys wait.

**Not in the copy:**

- **Live sign-ins and sign-in links,** so a stolen backup can't be used to sign in as a member. After a full restore, everyone signs in again.
- **The database's structure,** which is in `supabase/migrations/`.
- **Dashboard settings,** which are written down only in [`config-supabase.md`](config-supabase.md) and [`config-cloudflare.md`](config-cloudflare.md). Keep those current.

### Why these pieces

- **Our own copies, even if we pay for Supabase.** Free has no backups. Pro's go back 7 days, leave out photos and [are deleted with the project](https://supabase.com/docs/guides/platform/backups).
- **Backblaze, not R2.** The Cloudflare token our deploys use can change R2 buckets, including removing their locks. If it leaked, photos and backups could go together. Backblaze's lock can't be removed, even by us, and its keys can be limited to uploading.
- **`pg_dump`, not `supabase db dump`.** Supabase's command needs a user that can write, and leaves out `ensure_rls`, the trigger that protects new tables.
- **90 daily copies, not a mix of daily and weekly.** Thinning them out would save pennies. One rule is easier to explain, and every copy can be restored with its photos. The 90 days are our choice; the law doesn't name a number.

## Keys and key holders

Each copy is locked with two public keys, in [`recipients.txt`](../scripts/backup/recipients.txt). Either matching private key opens it. If both were lost, nobody could ever open the backups, so two people hold one each.

A holder keeps two things in a password manager: their private key, and a way into Backblaze that doesn't depend on email. That means the password and recovery codes, because admin@lumenetwork.org stops working if we lose the domain or Cloudflare, which may be the emergency we're in.

The keys are post-quantum, so a copy stolen today should stay locked even if future computers can break today's usual encryption.

## Security

- **This repo is public, so the job's logs are too.** It prints fixed messages, never data, and never uploads an artifact. Database errors show only their code.
- **Each password does one thing:** read the database, upload to Backblaze, or read the photos ([`config-backups.md`](config-backups.md) → Secrets).
- **Photos aren't encrypted by us,** since members already see each other's. Revisit that if R2 ever holds something more private.
- **What's left:** someone who can push to `main` could change the job. They could also deploy code that reads the live database, so this adds little.

**AI agents** often run on computers signed in to GitHub and Cloudflare, and could be tricked by text they read. So:

- They never get the private keys or the Backblaze login. Don't sign in to Backblaze in a browser an agent can control.
- They write and rehearse the restore code with made-up data. People run it on real data.
- A person reads every change to `backup.yml` and `scripts/backup/`, above all `recipients.txt`.

## Privacy

These are GDPR's basics as we read them, not legal advice.

- **Deleting a member.** They're gone from the live database at once, and from the last backup within 90 days. Until then we use backups only for restoring, never to look someone up. The app doesn't yet delete a member's photos along with their account.
- **After restoring an older copy,** the restore script deletes again whoever was deleted since. `deleted_accounts` lists them, by ID only.
- **The privacy notice,** when it's written, should mention the 90 days, and list Backblaze and GitHub, whose computers hold an unencrypted copy while the job runs.

**If a password or key leaks:**

- **A private key:** change the Backblaze passwords first, since the thief also needs the files. Then replace the key. It still opens older copies, and the lock stops us erasing the newest for 30 days.
- **`BACKUP_DB_URL`:** change its password, and treat it as a leak of members' data.
- If members' data may be exposed, tell the board the same day. GDPR allows 72 hours to report a serious leak.

## Looking after it

| When | What to do |
|---|---|
| Twice a year | Practice a real restore ([`process-restore.md`](process-restore.md) → Practicing). Only this proves the keys and instructions work. Update age and rclone in the [Dockerfile](../scripts/backup/Dockerfile) at the same time. |
| Anything in `scripts/backup/` changes | `npm run backup:rehearse`, which backs up and restores made-up data on your computer |
| We add a schema, or start using Supabase's Storage, Vault or Cron | The job fails until `lib.ts` says whether to copy it |
| We add an R2 bucket | Add it to the job. Nothing reminds us. |
| The app starts deleting photos | Delete the `media_objects` row before the file, or step 2 reports a loss |
| Supabase moves us to a new major Postgres version | Match it in the Dockerfile. Until then the job fails. |
| The database nears 100 MB | Nightly copies would use about 3 GB of the Free plan's 5 GB of monthly traffic. It was 15 MB on 2026-12-21. |

**Supabase Pro** ($25 a month) becomes worth it when the database nears 500 MB, or if the Free plan's pausing of quiet projects becomes a real risk. Its backups would be the quicker fix for everyday mistakes, with these as the independent copy.
