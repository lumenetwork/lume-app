// The backup job's steps, run by .github/workflows/backup.yml. How they fit together, and why:
// docs/strategy-backups.md.
//
//   node scripts/backup/backup.ts copy [--if-migrating]  copy the database, encrypt it and upload it
//   node scripts/backup/backup.ts photos                 mirror the photos, unless any have gone missing
//   node scripts/backup/backup.ts check                  restore the copy into a temporary database
//
// This repo's Actions logs are public. Print only fixed messages and BackupErrors, never data.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import {
  BackupError,
  backupName,
  EXPECTED_EMPTY_TABLES,
  hasShrunk,
  MIGRATIONS_TABLE,
  parseRecipients,
  pendingMigrations,
  unknownSchemas,
} from "./lib.ts";
import {
  buildTools,
  dumpDatabase,
  dumpToSql,
  encrypt,
  query,
  rclone,
  repoMigrations,
  REPO,
  restoreInto,
  withTemporaryDatabase,
} from "./tools.ts";

function setting(name: string): string {
  const value = process.env[name];
  // A reusable workflow gets an empty string, with no error, for a secret its caller didn't pass.
  if (!value) throw new BackupError(`${name} isn't set.`);
  return value;
}

const localCopy = () => join(setting("BACKUP_WORK_DIR"), "latest.dump");

async function copy({ onlyIfMigrating }: { onlyIfMigrating: boolean }) {
  const recipientsFile = process.env.BACKUP_RECIPIENTS ?? join(REPO, "scripts", "backup", "recipients.txt");
  const recipients = parseRecipients(await readFile(recipientsFile, "utf8"));
  const database = setting("BACKUP_DB_URL");
  const destination = `${setting("BACKUP_DESTINATION")}/database`;

  const versions = await query(database, `select version from ${MIGRATIONS_TABLE} order by version`);
  if (onlyIfMigrating && pendingMigrations(await repoMigrations(), versions).length === 0) {
    console.log("This deploy has no new migrations, so it needs no backup.");
    return;
  }

  const dump = await dumpDatabase(database);
  const encrypted = await encrypt(dump, recipients);
  const name = backupName(new Date(), versions.at(-1)!);
  await rclone(["rcat", `${destination}/${name}`], { input: encrypted });
  const sizes = await uploadedSizes(destination);
  if (sizes.get(name) !== encrypted.length) throw new BackupError("The uploaded backup isn't the size it should be.");
  console.log(`Uploaded ${name}.`);

  await mkdir(setting("BACKUP_WORK_DIR"), { recursive: true });
  await writeFile(localCopy(), dump, { mode: 0o600 });

  // The backup is safe by now. Everything below is about whether it's a good one.
  await dumpToSql(dump);
  if (onlyIfMigrating) return;

  const earlier = [...sizes.keys()].filter((other) => other < name).sort().at(-1);
  if (earlier && hasShrunk(sizes.get(earlier)!, encrypted.length)) {
    throw new BackupError(
      "This copy is over 20% smaller than the last one. If nobody deleted a lot on purpose, find out what's gone. " +
        "Tomorrow's is compared with this one, so this won't repeat by itself.",
    );
  }
  await checkNothingIsSkipped(database);
}

async function uploadedSizes(folder: string): Promise<Map<string, number>> {
  const files: { Name: string; Size: number }[] = JSON.parse((await rclone(["lsjson", folder])).toString());
  return new Map(files.map((file) => [file.Name, file.Size]));
}

async function checkNothingIsSkipped(database: string) {
  const schemas = await query(
    database,
    "select distinct schemaname from pg_tables where schemaname !~ '^pg_' and schemaname <> 'information_schema'",
  );
  const unknown = unknownSchemas(schemas);
  if (unknown.length > 0) {
    throw new BackupError(`Backups don't know about the schema ${unknown.join(", ")}. Add it to COPIED_SCHEMAS or SKIPPED_SCHEMAS.`);
  }
  // query_to_xml runs each count only if its table exists, which a plain query can't do.
  const used = await query(
    database,
    `select name from unnest(array[${EXPECTED_EMPTY_TABLES.map((table) => `'${table}'`).join(", ")}]) name
     where case when to_regclass(name) is not null
       then query_to_xml('select 1 from ' || name || ' limit 1', false, true, '')::text <> '' else false end`,
  );
  if (used.length > 0) throw new BackupError(`${used.join(", ")} now holds data, which backups skip. Decide whether to copy it.`);
}

async function photos() {
  const database = setting("BACKUP_DB_URL");
  const source = setting("BACKUP_PHOTOS_SOURCE");

  const missing = async () => {
    const stored = new Set((await rclone(["lsf", "-R", "--files-only", source])).toString().split("\n"));
    return (await query(database, "select r2_key from public.media_objects")).filter((key) => !stored.has(key));
  };
  // A photo uploaded or deleted while we look can seem to be missing, so look twice.
  let gone = await missing();
  if (gone.length > 0) {
    await sleep(Number(process.env.BACKUP_RECHECK_MS ?? 60_000));
    const still = new Set(await missing());
    gone = gone.filter((key) => still.has(key));
  }
  if (gone.length > 0) {
    throw new BackupError(
      "R2 is missing at least one file that media_objects lists, so the app didn't delete it. " +
        "Photos weren't mirrored, and the backup still has them. docs/process-restore.md, Photos, says how to find and restore them.",
    );
  }
  // Files deleted from the source are hidden at Backblaze, which erases them 90 days later.
  await rclone(["sync", "--immutable", source, `${setting("BACKUP_DESTINATION")}/media`]);
  console.log("Photos mirrored.");
}

async function check() {
  const sql = await dumpToSql(await readFile(localCopy()));
  await withTemporaryDatabase((database) => restoreInto(database, sql));
  console.log("The backup restores, with every row in place.");
}

const [command, ...flags] = process.argv.slice(2);
const commands: Record<string, () => Promise<void>> = {
  copy: () => copy({ onlyIfMigrating: flags.includes("--if-migrating") }),
  photos,
  check,
};

try {
  const step = commands[command ?? ""];
  if (!step) throw new BackupError("usage: node scripts/backup/backup.ts copy [--if-migrating] | photos | check");
  await buildTools();
  await step();
} catch (error) {
  // An unexpected error's message could quote data, so only its type and place are printed.
  const safe = error instanceof BackupError ? error.message : unexpected(error);
  console.error(process.env.GITHUB_ACTIONS ? `::error::${safe.replaceAll("\n", "%0A")}` : safe);
  process.exitCode = 1;
}

function unexpected(error: unknown): string {
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  return ["Unexpected error, message withheld:", (error as Error)?.name, ...(stack.match(/^\s+at .*$/gm) ?? [])].join("\n");
}
