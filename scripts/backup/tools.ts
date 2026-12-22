// Runs the toolbox (./Dockerfile) and the Supabase CLI. Data moves through pipes and memory, so
// nothing unencrypted is written to disk here.

import { execFile, spawn } from "node:child_process";
import { mkdtemp, copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  BackupError,
  COPIED_SCHEMAS,
  matchMigrations,
  MIGRATIONS_TABLE,
  missingColumns,
  postgresEnv,
  readColumn,
  readDump,
  redactFileNames,
  REQUIRED_TABLES,
  SKIPPED_TABLES,
} from "./lib.ts";

const IMAGE = "lume-backup-tools";
const HERE = fileURLToPath(new URL(".", import.meta.url));
export const REPO = join(HERE, "..", "..");
const MIGRATIONS_DIR = join(REPO, "supabase", "migrations");

const run = promisify(execFile);

export async function buildTools(): Promise<void> {
  if (process.env.BACKUP_TOOLS_BUILT) return;
  await run("docker", ["build", "-q", "-t", IMAGE, HERE]).catch((error) => {
    throw new BackupError(`Couldn't build the backup tools. Is Docker running?\n${error.stderr ?? error}`);
  });
}

interface ToolOptions {
  input?: Buffer | Readable;
  /** Passed by name, so values never appear on a command line. */
  env?: Record<string, string>;
  /** Extra `docker run` options. */
  docker?: string[];
  /** Exit codes to accept besides 0. */
  accept?: number[];
}

/** Runs a command in the toolbox and returns what it prints. */
export async function tool(command: string[], { input, env = {}, docker = [], accept = [] }: ToolOptions = {}) {
  const args = [
    "run",
    "--rm",
    "-i",
    // Lets the container reach a database on this computer, on Linux as well as Docker Desktop.
    "--add-host=host.docker.internal:host-gateway",
    ...Object.keys(env).flatMap((name) => ["-e", name]),
    ...docker,
    IMAGE,
    ...command,
  ];
  const child = spawn("docker", args, { env: { ...process.env, ...env } });
  const out: Buffer[] = [];
  const err: Buffer[] = [];
  child.stdout.on("data", (chunk) => out.push(chunk));
  child.stderr.on("data", (chunk) => err.push(chunk));
  // A command that fails early closes its input; its exit code below says why.
  child.stdin.on("error", () => {});
  if (input && !Buffer.isBuffer(input)) input.pipe(child.stdin);
  else child.stdin.end(input);

  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  if (code !== 0 && !accept.includes(code ?? -1)) {
    const detail = redactFileNames(Buffer.concat(err).toString()).trim();
    throw new BackupError(`${command[0]} failed (exit ${code}).\n${detail}`);
  }
  return Buffer.concat(out);
}

/** Runs SQL and returns its output, one line a row. Errors show only a code, since messages can quote data. */
export async function query(databaseUrl: string, sql: string): Promise<string[]> {
  const out = await psql(databaseUrl, Buffer.from(sql));
  return out.split("\n").filter(Boolean);
}

async function psql(databaseUrl: string, input: Buffer, options: string[] = []): Promise<string> {
  const command = ["psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=sqlstate", ...options];
  return (await tool(command, { input, env: postgresEnv(databaseUrl) })).toString();
}

/** All of the data worth keeping, as one compressed pg_dump archive taken at a single moment. */
export function dumpDatabase(databaseUrl: string): Promise<Buffer> {
  return tool(
    [
      "pg_dump",
      "-Fc",
      "--data-only",
      ...COPIED_SCHEMAS.map((schema) => `--schema=${schema}`),
      ...SKIPPED_TABLES.map((table) => `--exclude-table=${table}`),
    ],
    { env: postgresEnv(databaseUrl) },
  );
}

/** A dump as the SQL that loads it. Fails if the dump is damaged, cut off or missing key tables. */
export async function dumpToSql(dump: Buffer): Promise<string> {
  const sql = (await tool(["pg_restore", "-f", "-", "--data-only", "--no-owner"], { input: dump })).toString();
  const tables = readDump(sql);
  const empty = REQUIRED_TABLES.filter((table) => !tables.get(table)?.rows);
  if (empty.length > 0) throw new BackupError(`The backup has nothing in ${empty.join(", ")}.`);
  return sql;
}

export function encrypt(data: Buffer, recipients: string[]): Promise<Buffer> {
  return tool(["age", ...recipients.flatMap((key) => ["-r", key])], { input: data });
}

/** Decrypts with a private key that reaches age through a pipe and memory, never a disk or command line. */
export function decrypt(data: Buffer, privateKey: string): Promise<Buffer> {
  const script = 'IFS= read -r key; printf "%s\\n" "$key" > /key/id; exec age -d -i /key/id';
  return tool(["sh", "-c", script], {
    input: Buffer.concat([Buffer.from(`${privateKey}\n`), data]),
    docker: ["--tmpfs", "/key"],
  });
}

/** rclone, with whichever remotes the environment's RCLONE_CONFIG_* settings define. */
export function rclone(args: string[], options: ToolOptions = {}): Promise<Buffer> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[0].startsWith("RCLONE_CONFIG_")),
  );
  return tool(["rclone", ...args], { ...options, env });
}

export async function repoMigrations(): Promise<string[]> {
  return (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith(".sql")).sort();
}

const SUPABASE_CLI = createRequire(import.meta.url).resolve("supabase/dist/supabase.js");

function supabase(args: string[]) {
  return run(process.execPath, [SUPABASE_CLI, ...args]).catch((error) => {
    // The command holds the connection string, so report only what the CLI printed.
    throw new BackupError(`supabase ${args.slice(0, 2).join(" ")} failed.\n${error.stderr ?? ""}`);
  });
}

/** A Supabase project folder holding only the given migrations. The caller deletes it. */
async function projectFolder(migrations: string[], ports = { db: 23872, shadow: 23870 }): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "lume-restore-"));
  const config = await readFile(join(REPO, "supabase", "config.toml"), "utf8");
  const postgresVersion = /^major_version = (\d+)$/m.exec(config)?.[1];
  await mkdir(join(folder, "supabase", "migrations"), { recursive: true });
  await writeFile(
    join(folder, "supabase", "config.toml"),
    `project_id = "lume-restore-${ports.db}"\n[db]\nport = ${ports.db}\nshadow_port = ${ports.shadow}\n` +
      `major_version = ${postgresVersion}\n[db.seed]\nenabled = false\n`,
  );
  for (const file of migrations) {
    await copyFile(join(MIGRATIONS_DIR, file), join(folder, "supabase", "migrations", file));
  }
  return folder;
}

export async function applyMigrations(databaseUrl: string, migrations: string[]): Promise<void> {
  const folder = await projectFolder(migrations);
  try {
    await supabase(["db", "push", `--remote=${databaseUrl}`, "--yes", "--workdir", folder]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Runs `work` against an empty Supabase database on this computer, then deletes that database. */
export async function withTemporaryDatabase<T>(
  work: (databaseUrl: string) => Promise<T>,
  ports?: { db: number; shadow: number },
): Promise<T> {
  const folder = await projectFolder([], ports);
  try {
    await supabase(["db", "start", "--workdir", folder]);
    return await work(`postgresql://postgres:postgres@127.0.0.1:${ports?.db ?? 23872}/postgres`);
  } finally {
    await supabase(["stop", "--no-backup", "--workdir", folder]);
    await rm(folder, { recursive: true, force: true });
  }
}

/** Throws unless a database has no accounts, so no members either, and a restore can't replace real data. */
export async function assertEmpty(databaseUrl: string): Promise<void> {
  const [empty] = await query(databaseUrl, "select not exists (select 1 from auth.users)");
  if (empty !== "t") {
    throw new BackupError("That database already has members in it. Restore only into an empty project.");
  }
}

/**
 * Rebuilds the database in an empty Supabase project: the structure from the repo's migrations, up
 * to the ones the backup was made with, then the data. The nightly check and real restores both use
 * this, so the path we'd need in an emergency is tested every night.
 */
export async function restoreInto(databaseUrl: string, sql: string): Promise<void> {
  await assertEmpty(databaseUrl);
  const dump = readDump(sql);
  await applyMigrations(databaseUrl, matchMigrations(await repoMigrations(), readColumn(sql, MIGRATIONS_TABLE, "version")));

  const target = new Map<string, Set<string>>();
  for (const line of await query(
    databaseUrl,
    `select table_schema || '.' || table_name || ' ' || column_name from information_schema.columns
     where table_schema in (${COPIED_SCHEMAS.map((schema) => `'${schema}'`).join(", ")})`,
  )) {
    const [table, column] = line.split(" ") as [string, string];
    target.set(table, (target.get(table) ?? new Set()).add(column));
  }
  const missing = missingColumns(dump, target);
  if (missing.length > 0) {
    throw new BackupError(
      `The new database lacks ${missing.join(", ")}. For auth tables, the hosted project's Supabase is newer ` +
        "than the Supabase CLI's: update the `supabase` package.",
    );
  }

  await psql(databaseUrl, Buffer.from(`${PREPARE_TO_LOAD}\n${sql}`), ["--single-transaction"]);

  const tables = [...dump.keys()];
  const counts = await query(
    databaseUrl,
    tables.map((table) => `select count(*) from ${table.split(".").map((part) => `"${part}"`).join(".")}`).join(" union all ") + ";",
  );
  const wrong = tables.filter((table, index) => Number(counts[index]) !== dump.get(table)!.rows);
  if (wrong.length > 0) throw new BackupError(`Not every row was restored in ${wrong.join(", ")}.`);
}

/** Deletes sign-in accounts, and with them the members' profiles. */
export async function deleteAccounts(databaseUrl: string, ids: string[]): Promise<void> {
  if (!ids.every((id) => /^[0-9a-f-]{36}$/.test(id))) throw new BackupError("The list of deleted accounts isn't readable.");
  if (ids.length === 0) return;
  await query(databaseUrl, `delete from auth.users where id in (${ids.map((id) => `'${id}'`).join(", ")})`);
}

// Loads the tables in any order, and doesn't let triggers change rows on the way in. Some
// migrations insert rows, which the backup also has, so the tables are emptied first.
const PREPARE_TO_LOAD = `
set session_replication_role = replica;
do $$
begin
  execute (
    select 'truncate ' || string_agg(format('%I.%I', schemaname, tablename), ', ') || ' cascade'
    from pg_tables where schemaname = 'public'
  );
end
$$;
delete from ${MIGRATIONS_TABLE};
`;
