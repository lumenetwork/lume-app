import { bindings, defineConfig } from "cf/config";

/**
 * Cloudflare Worker configuration.
 * https://developers.cloudflare.com/cf/projects/cloudflare-config/
 *
 * Only a build in `hosted` mode (`npm run build:hosted`, for deploys) holds the live site's settings.
 * Every other build takes them from `.dev.vars` and has none without it, so a local run or test
 * can't reach the live accounts and email by mistake.
 */
export default defineConfig(({ mode }) => {
  const hosted = mode === "hosted";
  // A public setting. A hosted build carries the value written here. `.dev.vars` can fill only
  // bindings declared as secrets, so every other build declares the setting as one.
  const setting = (value: string) => (hosted ? bindings.text(value) : bindings.secret());

  return {
    // The Lume Network Cloudflare account, so deploys can't land in anyone's personal account.
    accountId: "4685bc02ce72ce8db09cb47e66d35b0f",
    worker: {
      // Only a hosted build has the live Worker's name, so deploying any other by mistake can't
      // replace the site.
      name: hosted ? "lume-app" : "lume-app-local",
      compatibilityDate: "2026-12-15",
      // postgres.js needs Node's net, tls and crypto APIs.
      compatibilityFlags: ["nodejs_compat"],
      entrypoint: "./workers/app.ts",
      // Run next to the Supabase database in North Virginia to minimize query round-trips.
      placement: { mode: "targeted", region: "aws:us-east-1" },
      // Version URLs would keep old versions public, security holes included, running on live data.
      // They default to on wherever workers.dev is on.
      previewUrls: false,
      observability: {
        enabled: true,
        traces: { enabled: true },
      },
      env: {
        HYPERDRIVE: bindings.hyperdrive({
          // `lume-db`, which reaches Supabase through its session pooler: the direct
          // connection is IPv6-only, and Hyperdrive can't reach it.
          id: "39adcfef0f744de0a4957970259655cc",
          // The local Supabase database from `npm run db:start`.
          dev: { connectionString: "postgresql://postgres:postgres@127.0.0.1:23882/postgres" },
        }),
        // Uploaded images and files, served by the app at /media/<key>.
        MEDIA: bindings.r2({ name: "lume-media" }),
        FORM_LIMITER: bindings.rateLimit({ namespace: "1001", simple: { limit: 5, period: 60 } }),
        AUTH_LIMITER: bindings.rateLimit({ namespace: "1002", simple: { limit: 30, period: 60 } }),

        SUPABASE_URL: setting("https://qeqgrbrmwoumfsxzemjw.supabase.co"),
        // Public: it identifies the project to Supabase Auth, and the Data API it would also open is off.
        SUPABASE_PUBLISHABLE_KEY: setting("sb_publishable_QwaUKKkED0cMqoTHfKAlXg_VeaPSVTr"),
        GOOGLE_SIGN_IN_ENABLED: setting("false"),
        // The `lumenetwork.org (Spin)` widget; its secret is TURNSTILE_SECRET_KEY.
        TURNSTILE_SITE_KEY: setting("0x4AAAAAAGzsOqT2VsVpNXaV"),
        EMAIL_FROM: setting("Lume Network <admin@lumenetwork.org>"),
        CONTACT_EMAIL: setting("admin@lumenetwork.org"),

        // Values live on the Worker (docs/process-deploy.md), and in `.dev.vars` locally.
        TURNSTILE_SECRET_KEY: bindings.secret(),
        POSTMARK_SERVER_TOKEN: bindings.secret(),
        POSTMARK_WEBHOOK_AUTH: bindings.secret(),
      },
    },
  };
});
