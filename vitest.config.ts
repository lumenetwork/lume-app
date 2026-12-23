import { defineConfig } from "vitest/config";

import { LOCAL_DATABASE_URL } from "./supabase/local.ts";

// Separate from vite.config.ts so tests don't load the Cloudflare and React Router plugins,
// which build the whole app.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    include: ["app/**/*.test.{ts,tsx}", "workers/**/*.test.ts", "supabase/tests/**/*.test.ts"],
    env: { DATABASE_URL: LOCAL_DATABASE_URL },
    // `npm run test:coverage` lists every app file, tested or not. Routes and components are
    // mostly covered by the e2e suite, which this doesn't measure.
    coverage: {
      include: ["app/**/*.{ts,tsx}", "workers/**/*.ts"],
      exclude: ["**/*.test.*", "app/lib/test-*.{ts,tsx}"],
      reporter: ["text"],
    },
  },
});
