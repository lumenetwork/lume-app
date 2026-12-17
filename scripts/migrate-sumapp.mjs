// Idempotent CLI for importing SumApp members, survey attributes, and relationship edges.
// Defaults strictly to --dry-run (parses CSV/JSON inputs and prints counts with zero DB calls).
// Pass --execute with DATABASE_URL set in the environment to write rows transactionally.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  normalizeSumAppExport,
  parseCsvRows,
  summarizeSumAppImportPlan,
} from "../app/lib/legacy-import.ts";

function printHelp() {
  console.log(`Usage:
  node scripts/migrate-sumapp.mjs --members <csv|json> --edges <csv|json> [--dry-run | --execute]
  node scripts/migrate-sumapp.mjs --json <bundle.json> [--dry-run | --execute]

Options:
  --members <path>  Path to SumApp members CSV or JSON array
  --edges <path>    Path to SumApp connections/edges CSV or JSON array
  --json <path>     Path to combined JSON { members: [...], edges: [...] }
  --dry-run         Parse and summarize without opening any DB connection (default)
  --execute         Execute transactional upserts against DATABASE_URL
  --help            Show this help`);
}

function argValue(argv, flag) {
  const index = argv.indexOf(flag);
  if (index === -1) return null;
  const next = argv[index + 1];
  return next && !next.startsWith("--") ? next : null;
}

function readRecords(filePath) {
  const abs = resolve(filePath);
  const raw = readFileSync(abs, "utf8");
  if (abs.toLowerCase().endsWith(".json")) {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error(`Expected JSON array in ${filePath}`);
    }
    return parsed;
  }
  return parseCsvRows(raw);
}

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) {
  printHelp();
  process.exit(0);
}

const bundlePath = argValue(argv, "--json");
const membersPath = argValue(argv, "--members");
const edgesPath = argValue(argv, "--edges");
const execute = argv.includes("--execute") && !argv.includes("--dry-run");

let input;
if (bundlePath) {
  const parsed = JSON.parse(readFileSync(resolve(bundlePath), "utf8"));
  input = {
    members: Array.isArray(parsed?.members) ? parsed.members : [],
    edges: Array.isArray(parsed?.edges) ? parsed.edges : [],
  };
} else if (membersPath && edgesPath) {
  input = {
    members: readRecords(membersPath),
    edges: readRecords(edgesPath),
  };
} else {
  console.error("Error: provide --json <bundle.json> or both --members <path> and --edges <path>.");
  printHelp();
  process.exit(2);
}

const dataset = normalizeSumAppExport(input);
const plan = summarizeSumAppImportPlan(dataset);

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
const { executeSumAppImport } = await import("../app/lib/legacy-import.server.ts");

const sql = createDb(databaseUrl);
try {
  const report = await executeSumAppImport(sql, dataset);
  console.log(JSON.stringify({ mode: "execute", report, warnings: dataset.warnings }, null, 2));
} finally {
  await sql.end();
}
