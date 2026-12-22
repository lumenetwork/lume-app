// Restores a backup into a new or temporary Supabase project. docs/process-restore.md has the steps.
//
//   npm run backup:restore -- --check <file>              can my key open this backup?
//   npm run backup:restore -- <file> [--newest <file>]    restore it
//
// `--newest` names the newest backup, when restoring an older one: accounts deleted between the two
// are deleted again.
//
// It asks for the private key and the target's connection string, and needs a person at a terminal:
// AI agents never handle either (docs/strategy-backups.md, AI agents).

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

import { BackupError, liveProjectRef, readColumn, readDump, restoreTargetRef } from "./lib.ts";
import { buildTools, decrypt, deleteAccounts, dumpToSql, REPO, restoreInto } from "./tools.ts";

async function ask(question: string, { hidden = false } = {}): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  const answer = prompt.question(question);
  muted = hidden;
  try {
    return (await answer).trim();
  } finally {
    prompt.close();
    if (hidden) process.stdout.write("\n");
  }
}

async function open(file: string, privateKey: string): Promise<string> {
  return dumpToSql(await decrypt(await readFile(file), privateKey));
}

const args = process.argv.slice(2);
const checkOnly = args.includes("--check");
const newestAt = args.indexOf("--newest");
const newest = newestAt === -1 ? undefined : args[newestAt + 1];
const [file] = args.filter((arg, index) => !arg.startsWith("--") && (newestAt === -1 || index !== newestAt + 1));

try {
  if (!file || (newestAt !== -1 && !newest)) {
    throw new BackupError("usage: npm run backup:restore -- [--check] <file> [--newest <file>]");
  }
  if (!process.stdin.isTTY) throw new BackupError("Run this yourself, in your own terminal.");
  await buildTools();

  const privateKey = await ask("Private key (it won't show): ", { hidden: true });
  if (!privateKey.startsWith("AGE-SECRET-KEY-")) throw new BackupError("A private key starts with AGE-SECRET-KEY-.");
  const sql = await open(file, privateKey);
  const tables = readDump(sql);
  console.log(`Your key opens this backup. It holds ${tables.size} tables and ${tables.get("public.profiles")!.rows} members.`);
  if (checkOnly) process.exit(0);

  const deleted = newest ? readColumn(await open(newest, privateKey), "public.deleted_accounts", "user_id") : [];

  const liveRef = liveProjectRef(await readFile(join(REPO, "cloudflare.config.ts"), "utf8"));
  const target = await ask("Session pooler connection string of the project to restore INTO (it won't show): ", { hidden: true });
  const ref = restoreTargetRef(target, liveRef);
  if ((await ask(`This fills project ${ref}. Type its ID to go ahead: `)) !== ref) throw new BackupError("Stopped. Nothing was changed.");

  console.log("Restoring…");
  await restoreInto(target, sql);
  await deleteAccounts(target, deleted);
  console.log("Restored, with every row in place. Go on to the next step in docs/process-restore.md.");
} catch (error) {
  console.error(error instanceof BackupError ? error.message : error);
  process.exitCode = 1;
}
