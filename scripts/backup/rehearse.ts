// Rehearses backing up and restoring on this computer, with made-up members and throwaway databases
// and storage. Run it after changing anything in this folder or the toolbox's versions:
//
//   npm run backup:rehearse
//
// It needs only Docker, and touches neither the live services nor your local lume-app database. The
// stand-in storage can't show what's particular to Backblaze: its lock, and hiding deleted files.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { matchMigrations, migrationVersion, readColumn, readDump } from "./lib.ts";
import {
  applyMigrations,
  buildTools,
  decrypt,
  deleteAccounts,
  dumpToSql,
  query,
  rclone,
  repoMigrations,
  restoreInto,
  tool,
  withTemporaryDatabase,
} from "./tools.ts";

const run = promisify(execFile);
const STORAGE = "lume-backup-rehearsal-storage";
const STORAGE_PORT = 23878;
const id = (n: number) => `5eed0000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const photo = (n: number) => `${id(n)}.png`;

const MEMBERS = `
insert into auth.users (id, email, aud, role)
select ('5eed0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'member' || n || '@example.org', 'authenticated', 'authenticated'
from generate_series(1, 40) n;
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
values (gen_random_uuid(), '${id(1)}', 'recovery_token', 'live-sign-in-token', 'member1@example.org');
insert into public.profiles (id, email, display_name, status)
select id, email, 'Member ' || right(id::text, 2), 'active' from auth.users;
insert into public.desires (author_id, title) values
  ('${id(1)}', E'Tabs\\tand\\nnew lines, \\\\. and a \\\\ slash'),
  ('${id(2)}', 'COPY public.profiles (id) FROM stdin;'),
  ('${id(3)}', 'Ünïcödé 🌱 "quotes" and ''more''');
insert into public.media_objects (r2_key, uploader_id, scope, filename, mime_type, byte_size)
select ('5eed0000-0000-4000-8000-' || lpad(n::text, 12, '0')) || '.png', '${id(1)}', 'members', 'p.png', 'image/png', 5
from generate_series(1, 3) n;
alter role lume_backup password 'rehearsal';
`;

/** Runs a step of the real backup job, as GitHub would, and returns whether it passed and what it said. */
async function job(args: string[], env: Record<string, string>) {
  const script = fileURLToPath(new URL("./backup.ts", import.meta.url));
  const options = { env: { ...process.env, ...env } };
  return run(process.execPath, [script, ...args], options).then(
    ({ stdout }) => ({ passed: true, said: stdout }),
    (error) => ({ passed: false, said: `${error.stdout}${error.stderr}` }),
  );
}

async function step(name: string, work: () => Promise<void>) {
  const started = Date.now();
  await work();
  console.log(`✓ ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
}

const inStorage = (script: string) => run("docker", ["exec", STORAGE, "sh", "-c", script]);
const files = async (folder: string) => (await rclone(["lsf", folder])).toString().split("\n").filter(Boolean).sort();

await buildTools();
process.env.BACKUP_TOOLS_BUILT = "yes";
const folder = await mkdtemp(join(tmpdir(), "lume-rehearsal-"));
try {
  await run("docker", [
    ..."run -d --rm --name".split(" "),
    STORAGE,
    "-p",
    `127.0.0.1:${STORAGE_PORT}:8080`,
    ..."lume-backup-tools sh -c".split(" "),
    "mkdir -p /data/lume-media /data/lume-backups && exec rclone serve s3 --dir-cache-time 0s --addr :8080 --auth-key rehearsal,rehearsal-secret /data",
  ]);
  for (const remote of ["B2", "R2"]) {
    Object.assign(process.env, {
      [`RCLONE_CONFIG_${remote}_TYPE`]: "s3",
      [`RCLONE_CONFIG_${remote}_PROVIDER`]: "Rclone",
      [`RCLONE_CONFIG_${remote}_ENDPOINT`]: `http://host.docker.internal:${STORAGE_PORT}`,
      [`RCLONE_CONFIG_${remote}_ACCESS_KEY_ID`]: "rehearsal",
      [`RCLONE_CONFIG_${remote}_SECRET_ACCESS_KEY`]: "rehearsal-secret",
    });
  }
  const newKey = async () => {
    const text = (await tool(["age-keygen"])).toString();
    return { publicKey: /age1pq1\w+/.exec(text)![0], privateKey: /AGE-SECRET-KEY-\S+/.exec(text)![0] };
  };
  const [first, second, stranger] = [await newKey(), await newKey(), await newKey()];
  const recipients = join(folder, "recipients.txt");
  await writeFile(recipients, `# First\n${first.publicKey}\n# Second\n${second.publicKey}\n`);

  await withTemporaryDatabase(
    async (admin) => {
      const allMigrations = await repoMigrations();
      const env = {
        BACKUP_DB_URL: admin.replace("postgres:postgres@", "lume_backup:rehearsal@"),
        BACKUP_DESTINATION: "b2:lume-backups",
        BACKUP_PHOTOS_SOURCE: "r2:lume-media",
        BACKUP_RECIPIENTS: recipients,
        BACKUP_RECHECK_MS: "100",
        BACKUP_WORK_DIR: join(folder, "work"),
      };
      const backups = () => files("b2:lume-backups/database");
      const fetchBackup = async (name: string) => rclone(["cat", `b2:lume-backups/database/${name}`]);

      await step("set up made-up members and photos", async () => {
        // Leave the newest migration out for now, as if the next deploy will bring it.
        await applyMigrations(admin, allMigrations.slice(0, -1));
        await query(admin, MEMBERS);
        await inStorage(`cd /data/lume-media && for n in 1 2 3; do echo "pic$n" > "$(printf '5eed0000-0000-4000-8000-%012d.png' $n)"; done`);
      });

      await step("a deploy with a new migration makes a backup first, and one without doesn't", async () => {
        const before = await job(["copy", "--if-migrating"], env);
        assert.ok(before.passed, before.said);
        assert.equal((await backups()).length, 1);
        await applyMigrations(admin, allMigrations);
        const after = await job(["copy", "--if-migrating"], env);
        assert.match(after.said, /needs no backup/);
        assert.equal((await backups()).length, 1);
      });

      await step("the nightly copy uploads an encrypted backup", async () => {
        const result = await job(["copy"], env);
        assert.ok(result.passed, result.said);
        const names = await backups();
        assert.equal(names.length, 2);
        assert.ok(names[1]!.endsWith(`_${migrationVersion(allMigrations.at(-1)!)}.dump.age`));
        assert.ok((await fetchBackup(names[1]!)).toString("latin1").startsWith("age-encryption.org/v1"));
      });

      // Independent of each other, so they run side by side.
      const parts = await Promise.allSettled([
        (async () => {
          await step("the nightly check restores it", async () => {
            const result = await job(["check"], env);
            assert.ok(result.passed, result.said);
          });
        })(),
        (async () => {
          await step("either key opens it, another key doesn't, and it holds no sign-in tokens", async () => {
            const backup = await fetchBackup((await backups()).at(-1)!);
            const [one, two] = await Promise.all([first, second].map((key) => decrypt(backup, key.privateKey)));
            assert.ok(one!.equals(two!));
            await assert.rejects(decrypt(backup, stranger.privateKey), /age|sh failed/);
            const sql = await dumpToSql(one!);
            assert.equal(readDump(sql).get("public.profiles")!.rows, 40);
            assert.ok(!sql.includes("live-sign-in-token"));
          });

          await step("the backup user can't change anything", async () => {
            for (const change of ["delete from public.desires", "delete from auth.users", "create table public.x (a int)"]) {
              await assert.rejects(query(env.BACKUP_DB_URL, `set default_transaction_read_only = off;\n${change};`), /42501/);
            }
          });
        })(),
        (async () => {
          await step("photos are mirrored, including a deletion the app made", async () => {
            const mirrored = await job(["photos"], env);
            assert.ok(mirrored.passed, mirrored.said);
            assert.deepEqual(await files("b2:lume-backups/media"), [photo(1), photo(2), photo(3)]);
            await query(admin, `delete from public.media_objects where r2_key = '${photo(3)}'`);
            await inStorage(`rm /data/lume-media/${photo(3)}`);
            assert.ok((await job(["photos"], env)).passed);
            assert.deepEqual(await files("b2:lume-backups/media"), [photo(1), photo(2)]);
          });

          await step("a photo that vanished stops the mirroring, and its name stays out of the log", async () => {
            await inStorage(`rm /data/lume-media/${photo(2)}`);
            const result = await job(["photos"], env);
            assert.equal(result.passed, false);
            assert.match(result.said, /missing at least one file/);
            assert.ok(!result.said.includes(id(2)));
            assert.deepEqual(await files("b2:lume-backups/media"), [photo(1), photo(2)]);
          });
        })(),
        (async () => {
          const [oldest] = await backups();
          const titles = "select md5(string_agg(title, '|' order by title)) from public.desires";
          const expected = await query(admin, titles);
          let deleted: string[] = [];

          await step("the next backup lists an account that was deleted", async () => {
            await query(admin, `delete from auth.users where id = '${id(40)}'`);
            const result = await job(["copy"], env);
            assert.ok(result.passed, result.said);
            const newest = await dumpToSql(await decrypt(await fetchBackup((await backups()).at(-1)!), first.privateKey));
            deleted = readColumn(newest, "public.deleted_accounts", "user_id");
            assert.deepEqual(deleted, [id(40)]);
          });

          await Promise.all([
            step("an older backup restores with its data intact, and deleted members stay deleted", async () => {
              const sql = await dumpToSql(await decrypt(await fetchBackup(oldest!), second.privateKey));
              const versions = readColumn(sql, "supabase_migrations.schema_migrations", "version");
              assert.equal(matchMigrations(allMigrations, versions).length, allMigrations.length - 1);
              await withTemporaryDatabase(
                async (restored) => {
                  await restoreInto(restored, sql);
                  assert.deepEqual(await query(restored, titles), expected);
                  assert.deepEqual(await query(restored, "select count(*) from pg_event_trigger where evtname = 'ensure_rls'"), ["1"]);
                  assert.deepEqual(await query(restored, "select count(*) from pg_tables where schemaname = 'public' and not rowsecurity"), ["0"]);
                  await deleteAccounts(restored, deleted);
                  assert.deepEqual(await query(restored, "select count(*) from public.profiles"), ["39"]);
                  await assert.rejects(restoreInto(restored, sql), /already has members/);
                },
                { db: 23868, shadow: 23866 },
              );
            }),
            (async () => {
              await step("data that backups don't cover fails the job, after uploading", async () => {
                const count = (await backups()).length;
                await query(admin, "create schema circles; create table circles.notes (id int)");
                const result = await job(["copy"], env);
                assert.equal(result.passed, false);
                assert.match(result.said, /schema circles/);
                assert.equal((await backups()).length, count + 1);
                await query(admin, "drop schema circles cascade; select vault.create_secret('made-up')");
                const vault = await job(["copy"], env);
                assert.equal(vault.passed, false);
                assert.match(vault.said, /vault\.secrets now holds data/);
                await query(admin, "delete from vault.secrets");
              });

              await step("a sudden loss of data fails the job, after uploading", async () => {
                const filler = "insert into public.desires (author_id, title) select null, gen_random_uuid()::text || n from generate_series(1, 2000) n";
                await query(admin, filler);
                assert.ok((await job(["copy"], env)).passed);
                const count = (await backups()).length;
                await query(admin, "delete from public.desires where author_id is null");
                const result = await job(["copy"], env);
                assert.equal(result.passed, false);
                assert.match(result.said, /over 20% smaller/);
                assert.equal((await backups()).length, count + 1);
              });
            })(),
          ]);
        })(),
      ]);
      const failures = parts.flatMap((part) => (part.status === "rejected" ? [part.reason] : []));
      if (failures.length > 0) throw new AggregateError(failures, failures.map(String).join("\n"));
    },
    { db: 23876, shadow: 23874 },
  );
  console.log("\nThe rehearsal passed.");
} finally {
  await run("docker", ["stop", "-t", "1", STORAGE]).catch(() => {});
  await rm(folder, { recursive: true, force: true });
}
