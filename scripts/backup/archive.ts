// Encrypts a folder or file and uploads it to `archive/` in the backup bucket, once. It's for files
// whose only copy is on someone's computer, such as the old WordPress site's export.
//
//   npm run backup:archive -- <name> <path>
//
// It asks for a Backblaze upload key. Nothing expires in `archive/`: erase it by hand when it's no
// longer needed. For its first 30 days nobody can.

import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { pipeline } from "node:stream/promises";

import { BackupError, parseRecipients } from "./lib.ts";
import { buildTools, rclone, REPO } from "./tools.ts";

const [name, path] = process.argv.slice(2);

try {
  if (!name || !path || !/^[a-z0-9-]+$/.test(name)) {
    throw new BackupError("usage: npm run backup:archive -- <name> <path>, with a name of a-z, 0-9 and dashes");
  }
  const recipientsFile = process.env.BACKUP_RECIPIENTS ?? join(REPO, "scripts", "backup", "recipients.txt");
  const recipients = parseRecipients(await readFile(recipientsFile, "utf8"));
  const destination = `${process.env.BACKUP_DESTINATION ?? "b2:lume-backups"}/archive`;
  if (!process.env.RCLONE_CONFIG_B2_TYPE) {
    if (!process.stdin.isTTY) throw new BackupError("Run this yourself, in your own terminal.");
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    process.env.RCLONE_CONFIG_B2_TYPE = "b2";
    process.env.RCLONE_CONFIG_B2_ACCOUNT = (await prompt.question("Backblaze keyID: ")).trim();
    process.env.RCLONE_CONFIG_B2_KEY = (await prompt.question("Backblaze applicationKey: ")).trim();
    prompt.close();
  }
  await buildTools();

  // Encrypt to a local file first: uploading a half-made archive would lock it in for 30 days.
  const folder = await mkdtemp(join(tmpdir(), "lume-archive-"));
  try {
    const encrypted = join(folder, "archive.tar.age");
    console.log("Encrypting…");
    const source = resolve(path);
    const tar = spawn("tar", ["-cf", "-", basename(source)], { cwd: dirname(source), stdio: ["ignore", "pipe", "inherit"] });
    const age = spawn("docker", ["run", "--rm", "-i", "lume-backup-tools", "age", ...recipients.flatMap((key) => ["-r", key])], {
      stdio: ["pipe", "pipe", "inherit"],
    });
    await Promise.all([
      finished(tar, "tar"),
      finished(age, "age"),
      pipeline(tar.stdout, age.stdin),
      pipeline(age.stdout, createWriteStream(encrypted)),
    ]);

    const file = `${new Date().toISOString().slice(0, 10)}_${name}.tar.age`;
    console.log("Uploading…");
    await rclone(["rcat", `${destination}/${file}`], { input: createReadStream(encrypted) });
    const uploaded: { Name: string; Size: number }[] = JSON.parse((await rclone(["lsjson", destination])).toString());
    if (uploaded.find((entry) => entry.Name === file)?.Size !== (await stat(encrypted)).size) {
      throw new BackupError("The uploaded archive isn't the size it should be. Don't rely on it.");
    }
    console.log(`Uploaded archive/${file}. Before deleting the original, download it and open it with your key.`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
} catch (error) {
  console.error(error instanceof BackupError ? error.message : error);
  process.exitCode = 1;
}

function finished(child: ReturnType<typeof spawn>, command: string): Promise<void> {
  return new Promise((done, fail) => {
    child.on("error", fail);
    child.on("close", (code) => (code === 0 ? done() : fail(new BackupError(`${command} failed (exit ${code}). Nothing was uploaded.`))));
  });
}
