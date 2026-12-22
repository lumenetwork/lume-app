# Backups: setup and settings

The accounts, keys and settings behind the backups that [`strategy-backups.md`](strategy-backups.md) describes. Restoring is in [`process-restore.md`](process-restore.md).

**Status: not set up yet.** Follow [Setting up](#setting-up), then delete this line.

## Where things live

| Piece | Value | Notes |
|---|---|---|
| Backblaze account | admin@lumenetwork.org, in **US West** | Two-factor sign-in with an authenticator app. Used only for setup, practice and real restores. |
| Bucket | `lume-backups`, private | Object Lock: 30 days from upload, compliance mode, so no key can erase a file sooner. Encrypted at rest (SSE-B2). |
| What expires | `database/` 90 days after upload, `media/` 90 days after a file is deleted from R2 | Lifecycle rules. `archive/` has none, so erase it by hand. |
| Monitor | healthchecks.io, one check | Expects a report daily at 09:23 UTC, with 6 hours' grace. |
| Database user | `lume_backup` | Reads everything, changes nothing. Created by a migration, without a password. |
| On/off switch | GitHub repository variable `BACKUPS_ENABLED` | Anything but `true` turns off the nightly job and the backup before deploys. |

## Secrets

In GitHub's `backup` environment, which admits only `main`:

| Secret | Is | Can |
|---|---|---|
| `BACKUP_DB_URL` | The session pooler's connection string, with the user `lume_backup.<project ID>` | Read the whole database |
| `B2_KEY_ID`, `B2_APPLICATION_KEY` | A Backblaze key for this bucket only | Add, list and hide files, but not open or erase them |
| `R2_BACKUP_ACCESS_KEY_ID`, `R2_BACKUP_SECRET_ACCESS_KEY` | An R2 token: **Object Read only**, `lume-media` only | Read the photos |
| `HEALTHCHECK_URL` | The check's ping address | Report a good or failed night |

To replace one, make the new one, update the secret, run the job by hand, then delete the old one.

### If one leaks

- **A holder's private key:** change the Backblaze passwords first, since the thief also needs the files. Then replace the key. It still opens older copies, and the lock stops us erasing the newest for 30 days.
- **`BACKUP_DB_URL`:** change its password, and treat it as a leak of members' data.
- **If members' data may be exposed,** it's good practice to tell the board the same day. GDPR allows 72 hours to report a serious leak.

## Setting up

A person does all of this, in their own terminal and browser, not one an AI agent controls. It needs Docker Desktop. Run commands from the repo folder.

### 1. Keys, for each of the two holders

```sh
docker build -t lume-backup-tools scripts/backup
docker run --rm lume-backup-tools age-keygen
```

It prints a long public key (`age1pq1…`) and a private key (`AGE-SECRET-KEY-PQ-1…`). Save the private key in your password manager, then close the terminal. Add the public key to [`recipients.txt`](../scripts/backup/recipients.txt), under a comment with your name.

### 2. Backblaze

Create the account, choosing **US West**, which can't be changed later. An account has one email address and one login, so the key holders share it.

Set up two-factor sign-in with an **authenticator app**. Backblaze otherwise emails its codes to admin@lumenetwork.org, which may be down in an emergency.

1. Each key holder saves the password and the same authenticator setup code in their own password manager, so both can always sign in.
2. Split the 10 backup codes between the holders. Each code works once.
3. Each holder signs in once, to check that nothing asks for email.

Then make a master application key in the console, open a shell with Backblaze's tool, and paste these in. Nothing is saved when you exit.

```sh
docker run --rm -it --entrypoint bash backblazeit/b2:latest
b2v5 account authorize
b2v5 bucket create --file-lock-enabled --default-server-side-encryption SSE-B2 \
  --lifecycle-rule '{"fileNamePrefix": "database/", "daysFromUploadingToHiding": 89, "daysFromHidingToDeleting": 1}' \
  --lifecycle-rule '{"fileNamePrefix": "media/", "daysFromUploadingToHiding": null, "daysFromHidingToDeleting": 90}' \
  lume-backups allPrivate
b2v5 bucket update --default-retention-mode compliance --default-retention-period "30 days" lume-backups
b2v5 bucket get lume-backups
b2v5 key create --bucket lume-backups github-backup listBuckets,listFiles,writeFiles
exit
```

Check that `bucket get` still shows both lifecycle rules. `key create` prints the values for `B2_KEY_ID` and `B2_APPLICATION_KEY`, once. Delete the master key in the console afterwards.

Backblaze's [data agreement for organizations](https://www.backblaze.com/company/policy/dpa-for-eea-eu-residents) covers what GDPR asks of a company that stores members' data. Check whether we have to sign it.

### 3. R2 token

In the Cloudflare dashboard, in the R2 section, create an API token with **Object Read only**, for the `lume-media` bucket only. It gives the two `R2_BACKUP_…` values.

### 4. The database user's password

The migration that creates `lume_backup` has to be deployed first. Generate a password with only letters and numbers, then:

```sh
docker run --rm -it lume-backup-tools psql "host=aws-2-us-east-1.pooler.supabase.com user=postgres.<project ID> dbname=postgres sslmode=verify-full sslrootcert=/etc/supabase-ca.crt"
\password lume_backup
```

`psql` first asks for the main database password. `\password` sends the new one already scrambled, so it stays out of logs and history. `BACKUP_DB_URL` is then:

`postgresql://lume_backup.<project ID>:<password>@aws-2-us-east-1.pooler.supabase.com:5432/postgres`

### 5. healthchecks.io

Create a check with the cron schedule `23 9 * * *` in UTC and 6 hours' grace. Have it email James and Naryan, at addresses that aren't at lumenetwork.org, so alerts still arrive if our domain is the problem.

### 6. GitHub

Create the `backup` environment **before** switching anything on: GitHub makes a missing one by itself, open to every branch. In Settings → Environments, limit it to `main`, and add the secrets.

### 7. Switch on, and prove it

```sh
gh variable set BACKUPS_ENABLED --body true
gh workflow run backup.yml
```

When it passes, **each key holder** signs in to Backblaze, downloads the newest file in `database/`, and checks that their key opens it:

```sh
npm run backup:restore -- --check <the downloaded file>
```

Then check that the upload key is as limited as it should be. In Backblaze's tool, signed in with `B2_KEY_ID`, both downloading a file and deleting one should be refused. As the account owner, erasing a file from today should be refused too.

### 8. Update the docs

Remove the "No database backups" gap from [`strategy-security.md`](strategy-security.md) and [`config-supabase.md`](config-supabase.md), change the status lines here and in [`strategy-backups.md`](strategy-backups.md), and add a devjournal entry.

## Saving files that aren't in the app

The old WordPress site's export exists only on James's computer. To encrypt a file or folder and upload it once, to `archive/`:

```sh
npm run backup:archive -- old-site scripts/temp-data
```

It asks for `B2_KEY_ID` and `B2_APPLICATION_KEY`. The export holds old passwords and addresses, so erase the archive when the content import is finished. Nobody can erase it in its first 30 days.
