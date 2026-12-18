import { reactRouter } from "@react-router/dev/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  // When this build was made, baked into its browser and server code alike, so an open tab can
  // tell when a deploy has replaced its code (app/lib/build-id.ts).
  define: {
    __BUILD_ID__: JSON.stringify(command === "build" ? new Date().toISOString() : "dev"),
  },
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwindcss(),
    reactRouter(),
  ],
  resolve: {
    tsconfigPaths: true,
  },
}));
