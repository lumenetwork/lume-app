import { defineConfig } from "vitest/config";

// Separate from vite.config.ts so tests don't load the Cloudflare and React Router plugins,
// which build the whole app.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    include: ["app/**/*.test.{ts,tsx}", "workers/**/*.test.ts"],
  },
});
