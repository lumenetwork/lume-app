// Prints "true" when a change touches only documentation: files under docs/, and the root
// AGENTS.md, CLAUDE.md and README.md. CI uses it to skip code checks and builds on docs-only PRs.
//
//   node scripts/is-docs-only.mjs --staged   the staged changes, before a commit
//   node scripts/is-docs-only.mjs <base>     the changes from <base> to HEAD, in CI

import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const DOCS_ONLY_PATHS = ["docs/", "AGENTS.md", "CLAUDE.md", "README.md"];
const NON_DOCS_PATHSPEC = [":/", ...DOCS_ONLY_PATHS.map((path) => `:(top,exclude)${path}`)];

function differs(diffArgs, pathspec = []) {
  try {
    execFileSync("git", ["diff", "--quiet", ...diffArgs, "--", ...pathspec], {
      stdio: ["ignore", "ignore", "pipe"],
    });
    return false;
  } catch (error) {
    if (error.status === 1) return true;
    throw error;
  }
}

function parseArgs(args) {
  if (args.length !== 1) return null;
  if (args[0] === "--staged") return ["--cached"];
  if (args[0].startsWith("-")) return null;
  if (/^0*$/.test(args[0])) return [];
  return [`${args[0]}...HEAD`];
}

const diffArgs = parseArgs(process.argv.slice(2));
if (diffArgs === null) {
  console.error("usage: node scripts/is-docs-only.mjs --staged | <base>");
  process.exit(2);
}

let result = false;
if (diffArgs.length > 0) {
  try {
    result = differs(diffArgs) && !differs(diffArgs, NON_DOCS_PATHSPEC);
  } catch (error) {
    console.error(`is-docs-only: ${error.message}`);
  }
}

console.log(String(result));
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `docs_only=${result}\n`);
