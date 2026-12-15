import { execFileSync } from "node:child_process";

process.env.REQUIRE_DB = "1";
execFileSync("npx", ["vitest", "run", "supabase/tests"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
