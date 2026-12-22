import { readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

import {
  backupName,
  hasShrunk,
  liveProjectRef,
  matchMigrations,
  missingColumns,
  parseRecipients,
  pendingMigrations,
  postgresEnv,
  readColumn,
  readDump,
  redactFileNames,
  restoreTargetRef,
  unknownSchemas,
} from "./lib.ts";

const LIVE = "abcdefghijklmnopqrst";
const OTHER = "tsrqponmlkjihgfedcba";

describe("parseRecipients", () => {
  test("reads the keys and ignores comments", () => {
    expect(parseRecipients("# James\nage1pq1abc\n\n# Second\r\nage1pq1def\r\n")).toEqual(["age1pq1abc", "age1pq1def"]);
  });

  test.each([
    ["no keys", "# none yet", /two different/],
    ["one key", "age1pq1abc", /two different/],
    ["the same key twice", "age1pq1abc\nage1pq1abc", /two different/],
    ["an older kind of key", "age1pq1abc\nage1def", /post-quantum/],
    ["a private key", "age1pq1abc\nAGE-SECRET-KEY-PQ-1XYZ", /PRIVATE/],
  ])("refuses %s", (_name, text, message) => {
    expect(() => parseRecipients(text)).toThrow(message);
  });
});

test("backup names sort by time", () => {
  const first = backupName(new Date("2026-12-22T09:23:05.123Z"), "20261219020000");
  expect(first).toBe("2026-12-22T092305Z_20261219020000.dump.age");
  expect(first < backupName(new Date("2026-12-22T10:00:00Z"), "20261219020000")).toBe(true);
});

test("a copy has shrunk when it's over 20% smaller", () => {
  expect(hasShrunk(1000, 800)).toBe(false);
  expect(hasShrunk(1000, 799)).toBe(true);
  expect(hasShrunk(1000, 5000)).toBe(false);
});

describe("reading a dump", () => {
  const sql = [
    "SET statement_timeout = 0;",
    'COPY public.profiles (id, "position", bio) FROM stdin;',
    "1\ta\tline one\\nline two",
    "2\tb\tCOPY public.fake (id) FROM stdin;",
    "3\tc\t\\\\.",
    "\\.",
    "",
    "COPY auth.users (id) FROM stdin;",
    "\\.",
    "",
  ].join("\n");

  test("finds each table's columns and rows, whatever members have typed", () => {
    expect([...readDump(sql)]).toEqual([
      ["public.profiles", { columns: ["id", "position", "bio"], rows: 3 }],
      ["auth.users", { columns: ["id"], rows: 0 }],
    ]);
  });

  test("reads one column", () => {
    expect(readColumn(sql, "public.profiles", "position")).toEqual(["a", "b", "c"]);
    expect(readColumn(sql, "public.missing", "id")).toEqual([]);
  });

  test("notices a dump that stops partway", () => {
    expect(() => readDump(sql.slice(0, 120))).toThrow(/cut off/);
  });

  test("lists what a database lacks", () => {
    const target = new Map([["public.profiles", new Set(["id", "position"])]]);
    expect(missingColumns(readDump(sql), target)).toEqual(["public.profiles.bio", "auth.users"]);
  });
});

describe("migrations", () => {
  const files = ["1_first.sql", "2_second.sql", "3_third.sql"];

  test("matches the ones a database has, in order", () => {
    expect(matchMigrations(files, ["2", "1"])).toEqual(["1_first.sql", "2_second.sql"]);
    expect(() => matchMigrations(files, ["1", "9"])).toThrow(/no file for 9/);
  });

  test("finds the ones it doesn't have yet", () => {
    expect(pendingMigrations(files, ["1", "2"])).toEqual(["3_third.sql"]);
    expect(pendingMigrations(files, ["1", "2", "3"])).toEqual([]);
  });
});

test("a schema nobody has decided about is unknown", () => {
  expect(unknownSchemas(["public", "auth", "storage", "circles"])).toEqual(["circles"]);
});

describe("choosing where to restore", () => {
  const pooler = (ref: string) => `postgresql://postgres.${ref}:pw@aws-2-us-east-1.pooler.supabase.com:5432/postgres`;

  test("accepts another project, by pooler or direct connection", () => {
    expect(restoreTargetRef(pooler(OTHER), LIVE)).toBe(OTHER);
    expect(restoreTargetRef(`postgresql://postgres:pw@db.${OTHER}.supabase.co:5432/postgres`, LIVE)).toBe(OTHER);
  });

  test.each([
    ["the live project", pooler(LIVE), /LIVE/],
    ["the live project's direct connection", `postgresql://postgres:pw@db.${LIVE}.supabase.co/postgres`, /LIVE/],
    ["this computer", "postgresql://postgres:postgres@127.0.0.1:23882/postgres", /off our computers/],
    ["a database it can't identify", "postgresql://postgres:pw@example.org/postgres", /Can't tell/],
    ["something that isn't a connection string", "hello", /isn't a connection string/],
  ])("refuses %s", (_name, url, message) => {
    expect(() => restoreTargetRef(url, LIVE)).toThrow(message);
  });

  test("knows the live project from the real deploy settings", () => {
    const config = readFileSync(new URL("../../cloudflare.config.ts", import.meta.url), "utf8");
    expect(liveProjectRef(config)).toMatch(/^[a-z0-9]{20}$/);
    expect(() => liveProjectRef("SUPABASE_URL: elsewhere")).toThrow(/refusing/);
  });
});

describe("connecting", () => {
  test("a hosted database has to prove it's Supabase", () => {
    expect(postgresEnv(`postgresql://lume_backup.${LIVE}:p%40ss@pooler.supabase.com:5432/postgres`)).toEqual({
      PGHOST: "pooler.supabase.com",
      PGPORT: "5432",
      PGUSER: `lume_backup.${LIVE}`,
      PGPASSWORD: "p@ss",
      PGDATABASE: "postgres",
      PGSSLMODE: "verify-full",
      PGSSLROOTCERT: "/etc/supabase-ca.crt",
    });
  });

  test("a local one is reached from inside the toolbox", () => {
    expect(postgresEnv("postgresql://postgres:postgres@127.0.0.1:23882/postgres")).toMatchObject({
      PGHOST: "host.docker.internal",
      PGPORT: "23882",
      PGSSLMODE: "disable",
    });
  });
});

test("stored files' names stay out of the logs", () => {
  expect(redactFileNames("ERROR : 0b5c1f0e-1111-4222-8333-944455556666.png: not found")).toBe("ERROR : <file>: not found");
});
