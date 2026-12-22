import { defineConfig } from "vitest/config";

import { LOCAL_DATABASE_URL } from "./supabase/local";

// Separate from vite.config.ts so tests don't load the Cloudflare and React Router plugins,
// which build the whole app.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    include: ["app/**/*.test.{ts,tsx}", "workers/**/*.test.ts", "supabase/tests/**/*.test.ts", "scripts/**/*.test.ts"],
    env: { DATABASE_URL: LOCAL_DATABASE_URL },
  },
});
