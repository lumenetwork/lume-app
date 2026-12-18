// Imports members and Gathering registrations from the old lumenetwork.org WordPress database dump.
// Dry run by default: reads the dump and prints counts, with no database connection and no names or
// emails. --execute writes to DATABASE_URL in one transaction, and running it again is safe.
// --avatars names a JSON file of members' photos already uploaded to the MEDIA bucket:
// { "<member ID>": { "r2Key", "filename", "mimeType", "byteSize" } }.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { MEDIA_KEY, MEDIA_TYPES } from "../app/lib/media.ts";
import {
  normalizeGatheringRegistrations,
  normalizeWordPressMembers,
  readWordPressDump,
} from "../app/lib/legacy-wordpress.ts";

function printHelp() {
  console.log(`Usage:
  node scripts/migrate-legacy-wordpress.mjs --sql <dump.sql> [--avatars <photos.json>] [--legacy-source lume_sql] [--dry-run | --execute]

Options:
  --sql <path>            The WordPress MySQL dump (wp db export or WP Migrate)
  --avatars <path>        Members' photos already in the MEDIA bucket, by member ID
  --legacy-source <name>  Source identifier for idempotent upserts (default: lume_sql)
  --dry-run               Read and summarize without opening any DB connection (default)
  --execute               Write to DATABASE_URL in one transaction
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
const legacySource = argValue(argv, "--legacy-source") ?? "lume_sql";
const execute = argv.includes("--execute") && !argv.includes("--dry-run");
if (!sqlPath) {
  console.error("Error: specify --sql <path>.");
  printHelp();
  process.exit(2);
}

const avatarsPath = argValue(argv, "--avatars");
const storedAvatars = new Map();
if (avatarsPath) {
  const raw = JSON.parse(readFileSync(resolve(avatarsPath), "utf8"));
  for (const [legacyId, a] of Object.entries(raw)) {
    const valid =
      MEDIA_KEY.test(a?.r2Key ?? "") &&
      typeof a.filename === "string" &&
      MEDIA_TYPES[a.r2Key.split(".").pop()]?.type === a.mimeType &&
      Number.isInteger(a.byteSize) &&
      a.byteSize > 0;
    if (!valid) {
      console.error(`Error: photo entry for member ${legacyId} in ${avatarsPath} is malformed.`);
      process.exit(2);
    }
    storedAvatars.set(legacyId, { r2Key: a.r2Key, filename: a.filename, mimeType: a.mimeType, byteSize: a.byteSize });
  }
}

const dump = readWordPressDump(readFileSync(resolve(sqlPath), "utf8"));
const { members, warnings: memberWarnings } = normalizeWordPressMembers(dump, { legacySource });
const { registrations, warnings: registrationWarnings, skipped } = normalizeGatheringRegistrations(dump, members, {
  legacySource,
});

const count = (items, test) => items.filter(test).length;
const byGathering = {};
for (const r of registrations) {
  const g = (byGathering[r.gathering] ??= { registrations: 0, members: 0, nonMembers: 0, paid: 0, processing: 0, other: 0 });
  g.registrations++;
  if (r.memberLegacyId) g.members++;
  else g.nonMembers++;
  if (r.paymentStatus === "Paid") g.paid++;
  else if (r.paymentStatus === "Processing") g.processing++;
  else g.other++;
}

const summary = {
  legacySource,
  tablePrefix: dump.tablePrefix,
  members: {
    total: members.length,
    withEmail: count(members, (m) => m.email),
    withBio: count(members, (m) => m.bio),
    withPhotoUrl: count(members, (m) => m.legacyAvatarUrl),
    withStoredPhoto: count(members, (m) => storedAvatars.has(m.legacyId)),
    storedPhotosForUnknownMembers: [...storedAvatars.keys()].filter((id) => !members.some((m) => m.legacyId === id)).length,
    withLocation: count(members, (m) => m.location),
    withCountry: count(members, (m) => m.countryCode),
    withOrganization: count(members, (m) => m.organization),
    withWebsite: count(members, (m) => m.website),
    withReferrer: count(members, (m) => m.membershipReferrerLegacyId),
    withMembershipRate: count(members, (m) => m.membershipRate),
    withLastAccess: count(members, (m) => m.lastAccessAt),
    neverExpires: count(members, (m) => !m.legacyExpiresAt),
  },
  gatheringRegistrations: {
    total: registrations.length,
    distinctMembers: new Set(registrations.map((r) => r.memberLegacyId).filter(Boolean)).size,
    skipped,
    byGathering,
  },
  warnings: [...memberWarnings, ...registrationWarnings],
};

if (!execute) {
  console.log(JSON.stringify({ mode: "dry-run", ...summary }, null, 2));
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
  const report = await executeLegacyLumeImport(sql, {
    legacySource,
    members,
    categories: [],
    threads: [],
    posts: [],
    events: [],
    resources: [],
    surveyAttributes: [],
    gatheringRegistrations: registrations,
    warnings: [],
  }, { storedAvatars });
  console.log(JSON.stringify({ mode: "execute", legacySource, report, warnings: summary.warnings }, null, 2));
} finally {
  await sql.end();
}
