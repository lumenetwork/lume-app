// The backup and restore logic that touches nothing outside itself, so unit tests can cover it.

/** Schemas whose tables go in each backup. */
export const COPIED_SCHEMAS = ["public", "auth", "supabase_migrations"];

/** Schemas Supabase runs itself and recreates in a new project. */
export const SKIPPED_SCHEMAS = [
  "_analytics",
  "_realtime",
  "_supavisor",
  "cron",
  "extensions",
  "graphql",
  "graphql_public",
  "net",
  "pgbouncer",
  "realtime",
  "storage",
  "supabase_functions",
  "vault",
];

/**
 * Tables in skipped schemas that would hold our data if the app started using that feature. While
 * they're empty, skipping them loses nothing.
 */
export const EXPECTED_EMPTY_TABLES = ["cron.job", "storage.buckets", "vault.secrets"];

/**
 * Tables left out of the copied schemas. Most hold live sign-in state, which would let whoever
 * opened a backup sign in as a member. The rest belong to Supabase or exist only locally.
 */
export const SKIPPED_TABLES = [
  "auth.audit_log_entries",
  "auth.flow_state",
  "auth.mfa_amr_claims",
  "auth.mfa_challenges",
  "auth.one_time_tokens",
  "auth.refresh_tokens",
  "auth.schema_migrations",
  "auth.sessions",
  "supabase_migrations.seed_files",
];

/** Tables that are never empty in a real backup. */
export const REQUIRED_TABLES = ["auth.users", "public.profiles", "supabase_migrations.schema_migrations"];

export const MIGRATIONS_TABLE = "supabase_migrations.schema_migrations";

/** A message that's safe to print in GitHub's public logs, as other errors may not be. */
export class BackupError extends Error {
  override name = "BackupError";
}

/** The public keys in `recipients.txt`, refusing fewer than two or any that isn't post-quantum. */
export function parseRecipients(text: string): string[] {
  const keys = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  if (keys.some((key) => /secret/i.test(key))) {
    throw new BackupError("recipients.txt holds a PRIVATE key. Treat that key as leaked: remove it and make a new one.");
  }
  if (keys.some((key) => !/^age1pq1[0-9a-z]+$/.test(key))) {
    throw new BackupError("Every key in recipients.txt must be post-quantum, starting with age1pq1.");
  }
  if (new Set(keys).size < 2) {
    throw new BackupError("recipients.txt needs two different public keys, so losing one key can't lose the backups.");
  }
  return keys;
}

/** `2026-12-22T092300Z_20261219020000.dump.age`: when it was made, and the newest migration in it. */
export function backupName(at: Date, latestMigration: string): string {
  const time = at.toISOString().replace(/\.\d+Z$/, "Z").replaceAll(":", "");
  return `${time}_${latestMigration}.dump.age`;
}

/** Whether a copy is over 20% smaller than the one before, a sign that data has gone missing. */
export function hasShrunk(previousBytes: number, currentBytes: number): boolean {
  return currentBytes < previousBytes * 0.8;
}

export interface DumpedTable {
  columns: string[];
  rows: number;
}

const COPY_HEADER = /^COPY (\S+) \((.*)\) FROM stdin;$/;

/** Each table in a plain-SQL data dump, with its columns and row count. */
export function readDump(sql: string): Map<string, DumpedTable> {
  const tables = new Map<string, DumpedTable>();
  forEachRow(sql, {
    table: (name, columns) => tables.set(name, { columns, rows: 0 }),
    row: (name) => tables.get(name)!.rows++,
  });
  return tables;
}

/** One column's values from a plain-SQL data dump. For plain values such as IDs: escapes stay as they are. */
export function readColumn(sql: string, table: string, column: string): string[] {
  const values: string[] = [];
  let index = -1;
  forEachRow(sql, {
    table: (name, columns) => {
      if (name === table) index = columns.indexOf(column);
    },
    row: (name, line) => {
      if (name === table && index >= 0) values.push(line.split("\t")[index]!);
    },
  });
  return values;
}

function forEachRow(
  sql: string,
  visit: { table: (name: string, columns: string[]) => void; row: (name: string, line: string) => void },
) {
  let current: string | null = null;
  let start = 0;
  while (start < sql.length) {
    let end = sql.indexOf("\n", start);
    if (end === -1) end = sql.length;
    const line = sql.slice(start, end).replace(/\r$/, "");
    start = end + 1;
    if (current !== null) {
      // COPY escapes newlines and backslashes, so a row is one line and only the end is `\.`.
      if (line === "\\.") current = null;
      else visit.row(current, line);
      continue;
    }
    const header = COPY_HEADER.exec(line);
    if (header) {
      current = header[1]!.replaceAll('"', "");
      visit.table(current, header[2]!.split(", ").map((column) => column.replaceAll('"', "")));
    }
  }
  if (current !== null) throw new BackupError("The backup is cut off partway through a table.");
}

/** The migration files that match the versions a database has recorded, in order. */
export function matchMigrations(files: string[], versions: string[]): string[] {
  const byVersion = new Map(files.map((file) => [migrationVersion(file), file]));
  const missing = versions.filter((version) => !byVersion.has(version));
  if (missing.length > 0) {
    throw new BackupError(`supabase/migrations has no file for ${missing.join(", ")}. Update your copy of the repo.`);
  }
  return [...versions].sort().map((version) => byVersion.get(version)!);
}

/** The repo's migrations that a database hasn't recorded yet. */
export function pendingMigrations(files: string[], versions: string[]): string[] {
  const recorded = new Set(versions);
  return files.filter((file) => !recorded.has(migrationVersion(file)));
}

export function migrationVersion(file: string): string {
  return file.split("_", 1)[0]!;
}

/** Schemas with tables that backups neither copy nor knowingly skip. */
export function unknownSchemas(schemas: string[]): string[] {
  const known = new Set([...COPIED_SCHEMAS, ...SKIPPED_SCHEMAS]);
  return schemas.filter((schema) => !known.has(schema));
}

/** Tables or columns in a dump that the database being restored into doesn't have. */
export function missingColumns(dump: Map<string, DumpedTable>, target: Map<string, Set<string>>): string[] {
  return [...dump].flatMap(([table, { columns }]) => {
    const existing = target.get(table);
    if (!existing) return [table];
    return columns.filter((column) => !existing.has(column)).map((column) => `${table}.${column}`);
  });
}

/** The live Supabase project's ID, from the setting deploys use, so it's right even after a rebuild. */
export function liveProjectRef(cloudflareConfig: string): string {
  const ref = /SUPABASE_URL: setting\("https:\/\/([a-z0-9]{20})\.supabase\.co"\)/.exec(cloudflareConfig)?.[1];
  if (!ref) throw new BackupError("Can't tell which Supabase project is live from cloudflare.config.ts, so refusing to restore.");
  return ref;
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "host.docker.internal"]);

export function isLocal(databaseUrl: string): boolean {
  return LOCAL_HOSTS.has(new URL(databaseUrl).hostname);
}

/** The Supabase project a person may restore into. Throws for the live one, and for this computer. */
export function restoreTargetRef(databaseUrl: string, liveRef: string): string {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new BackupError("That isn't a connection string. Copy the session pooler's from the project's Connect panel.");
  }
  if (databaseUrl.includes(liveRef)) {
    throw new BackupError("That's the LIVE project. Restore into a new or temporary project instead.");
  }
  if (isLocal(databaseUrl)) {
    throw new BackupError("Real member data stays off our computers. Restore into a temporary Supabase project.");
  }
  const ref =
    /^postgres\.([a-z0-9]{20})$/.exec(decodeURIComponent(url.username))?.[1] ??
    /^db\.([a-z0-9]{20})\.supabase\.co$/.exec(url.hostname)?.[1];
  if (!ref) throw new BackupError("Can't tell which Supabase project that is, so refusing to restore into it.");
  return ref;
}

/**
 * Postgres connection settings as environment variables, which keep the password off command lines.
 * Anything but a local database must prove, with a certificate, that it's Supabase.
 */
export function postgresEnv(databaseUrl: string): Record<string, string> {
  const url = new URL(databaseUrl);
  const local = isLocal(databaseUrl);
  return {
    PGHOST: local ? "host.docker.internal" : url.hostname,
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: url.pathname.slice(1) || "postgres",
    ...(local ? { PGSSLMODE: "disable" } : { PGSSLMODE: "verify-full", PGSSLROOTCERT: "/etc/supabase-ca.crt" }),
  };
}

/** Hides stored files' names, since GitHub's logs for this repo are public. */
export function redactFileNames(text: string): string {
  return text.replace(/[0-9a-f]{8}-[0-9a-f-]{27}\.[a-z0-9]{2,5}/g, "<file>");
}
