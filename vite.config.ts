import { existsSync, readFileSync } from "node:fs";

import { reactRouter } from "@react-router/dev/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// `vite preview` serves the last build as it is, and a production build holds the production Supabase
// address, so serving one locally would sign people in against the live site.
function refuseProductionBuild() {
  const output = ".cloudflare/output/v1/config.json";
  if (!existsSync(output)) return;
  const { buildContext } = JSON.parse(readFileSync(output, "utf8"));
  if (buildContext?.mode === "production") {
    throw new Error("The last build is a production build. Run `npm run build:preview` first.");
  }
}

export default defineConfig(({ command, isPreview }) => {
  if (isPreview) refuseProductionBuild();
  return {
    // When this build was made, baked into its browser and server code alike, so an open tab can
    // tell when a deploy has replaced its code (app/lib/build-id.ts).
    define: {
      __BUILD_ID__: JSON.stringify(command === "build" ? new Date().toISOString() : "dev"),
    },
    plugins: [
      cloudflare(),
      tailwindcss(),
      reactRouter(),
    ],
    resolve: {
      tsconfigPaths: true,
    },
    // Local sign-in emails link only to these ports (supabase/config.toml), so a server whose port
    // is taken stops instead of moving to another.
    server: { port: 23800, strictPort: true },
    preview: { port: 23801, strictPort: true },
  };
});
