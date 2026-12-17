// Idempotent CLI for importing legacy Lume SQL/JSON exports into Supabase Postgres.
// Defaults strictly to --dry-run (parses input and prints summary counts with zero DB calls).
// Pass --execute with DATABASE_URL set in the environment to write rows transactionally.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  extractLegacyTablesFromSql,
  normalizeLegacyLumeDataset,
  summarizeLegacyImportPlan,
} from "../app/lib/legacy-import.ts";

function printHelp() {
  console.log(`Usage:
  node scripts/migrate-legacy-sql.mjs --sql <path> [--legacy-source lume_sql] [--dry-run | --execute]
  node scripts/migrate-legacy-sql.mjs --json <path> [--legacy-source lume_sql] [--dry-run | --execute]

Options:
  --sql <path>            Path to legacy MySQL/Postgres SQL dump
  --json <path>           Path to pre-extracted JSON { members, categories, threads, posts, events, resources }
  --legacy-source <name>  Source identifier for idempotent upserts (default: lume_sql)
  --dry-run               Parse and summarize without opening any DB connection (default)
  --execute               Execute transactional upserts against DATABASE_URL
  --help                  Show this help`);
}

function argValue(argv, flag) {
  const index = argv.indexOf(flag);
  if (index === -1) return null;
  const next = argv[index + 1];
  return next && !next.startsWith("--") ? next : null;
}

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  printHelp();
  process.exit(0);
}

const sqlPath = argValue(argv, "--sql");
const jsonPath = argValue(argv, "--json");
const legacySource = argValue(argv, "--legacy-source") ?? "lume_sql";
const execute = argv.includes("--execute") && !argv.includes("--dry-run");

if ((!sqlPath && !jsonPath) || (sqlPath && jsonPath)) {
  console.error("Error: specify either --sql <path> or --json <path>.");
  printHelp();
  process.exit(2);
}

const rawTables = sqlPath
  ? extractLegacyTablesFromSql(readFileSync(resolve(sqlPath), "utf8"))
  : JSON.parse(readFileSync(resolve(jsonPath), "utf8"));

const dataset = normalizeLegacyLumeDataset(rawTables, { legacySource });
const plan = summarizeLegacyImportPlan(dataset);

if (!execute) {
  console.log(JSON.stringify({ mode: "dry-run", ...plan }, null, 2));
  process.exit(0);
}

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error("Error: DATABASE_URL must be set in the environment when running with --execute.");
  process.exit(2);
}

const { createDb } = await import("../app/lib/db.server.ts");
const { executeLegacyLumeImport } = await import("../app/lib/legacy-import.server.ts");

const sql = createDb(databaseUrl);
try {
  const report = await executeLegacyLumeImport(sql, dataset);
  console.log(
    JSON.stringify({ mode: "execute", legacySource: dataset.legacySource, report, warnings: dataset.warnings }, null, 2),
  );
} finally {
  await sql.end();
}
