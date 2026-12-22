# Restoring from a backup

What to do when data is lost or damaged. How the backups work is in [`strategy-backups.md`](strategy-backups.md).

**Status: rehearsed with made-up data only.** Correct this doc during the first practice with a real backup.

## Before you start

You need Docker Desktop, this repo with `npm install` done, a private key, and a way into Backblaze.

- **Never restore over the live database.** The script refuses to. Even if everything is broken, it may hold things the backup doesn't.
- **Stop the damage first.** If a deploy is causing it, roll the Worker back ([`process-deploy.md`](process-deploy.md) → When things go wrong).
- **Run this yourself, not through an AI agent.** It handles your private key and members' data. An agent can help you read this doc.
- **Real data stays off our computers.** The downloaded file is encrypted, and the script opens it only in memory.

## Restore into a new project

Every case below starts here.

1. In Supabase, create a project in `us-east-1`. If it's temporary, name it `DELETE-ME-restore-<date>`. The Free plan allows two active projects.
2. In Backblaze, download the backup you want from `lume-backups/database/`. The name gives its time, in UTC. If it isn't the newest, download the newest too.
3. In your own terminal:

   ```sh
   npm run backup:restore -- <file> --newest <newest file>
   ```

   Leave out `--newest` if `<file>` is the newest. With it, members who were deleted after `<file>` was made are deleted again.

It asks for your private key, then for the new project's session pooler connection string, from its **Connect** panel. It builds the tables, loads the data and checks that every row arrived.

## Getting some of the data back

1. Restore into a temporary project, from a copy made before the damage.
2. Find the lost rows there, in the SQL Editor.
3. Copy them to the live database, one table at a time. Write down what each statement will change before you run it. Watch for rows that have changed for good reasons since.
4. Delete the temporary project. **Check that its ID isn't the live one's** in [`config-supabase.md`](config-supabase.md): deleting the wrong project can't be undone.

## Rebuilding everything

For when the live project is gone or can't be trusted.

1. Restore the newest good copy into a new project, to keep.
2. Redo its dashboard settings from [`config-supabase.md`](config-supabase.md): Data API, sign-in email and templates, URLs, code length, pool size.
3. Give `lume_backup` a password ([`config-backups.md`](config-backups.md) → The database user's password).
4. Point everything at the new project:
   - Hyperdrive's `lume-db`
   - `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `cloudflare.config.ts`
   - GitHub's `SUPABASE_DB_URL` and `BACKUP_DB_URL`
5. Push to deploy.
6. If photos were lost too, see [Photos](#photos).
7. Sign in, open a profile with a photo, and look at the calendar. Everyone else has to sign in again.
8. Tell members what was lost: anything they did after the backup was made.

## Photos

If the nightly job says R2 is missing a file, find out why before restoring it. Something other than the app deleted it.

Make two temporary keys: a Backblaze key that can read `lume-backups`, and an R2 token with **Object Read & Write** on `lume-media`. Then open a shell with rclone in it:

```sh
docker run --rm -it lume-backup-tools sh
export RCLONE_CONFIG_B2_TYPE=b2 RCLONE_CONFIG_B2_ACCOUNT=<key ID> RCLONE_CONFIG_B2_KEY=<key>
export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare RCLONE_CONFIG_R2_REGION=auto RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
export RCLONE_CONFIG_R2_ENDPOINT=https://4685bc02ce72ce8db09cb47e66d35b0f.r2.cloudflarestorage.com
export RCLONE_CONFIG_R2_ACCESS_KEY_ID=<ID> RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=<secret>

# What's in the backup but not in R2
rclone check --one-way --size-only --missing-on-dst - b2:lume-backups/media r2:lume-media

# Put it back. Files already in R2 are left alone.
rclone copy --ignore-existing b2:lume-backups/media r2:lume-media
```

To bring back photos the app itself deleted, add `--b2-version-at "2026-12-20 10:00:00"` to both commands. It shows the backup as it was at that time. Delete both keys when you're done.

## Practicing

It's good practice to do this about twice a year. A key holder and whoever would do the restoring:

1. Restore the newest backup into a temporary project, following this doc exactly. Fix the doc wherever it's wrong.
2. Look at a few tables in the SQL Editor. Is recent activity there?
3. Run the first `rclone check` command in [Photos](#photos), which proves the photos can be read.
4. Write down how long it took, below.
5. Delete the temporary project, after checking its ID.

| Date | Who | Backup from | Time taken | What we fixed |
|---|---|---|---|---|
