import { env, waitUntil } from "cloudflare:workers";
import { redirect, type MiddlewareFunction } from "react-router";

import { servicesContext, type Viewer, type ViewerAccess } from "~/context";
import { authEventRecorder } from "~/lib/auth-events.server";
import { getViewerAccess, VISITOR_ACCESS } from "~/lib/auth.server";
import { asActor, createDb, type Db } from "~/lib/db.server";
import { describeSendFailure, type PostmarkMessage, sendPostmarkEmail } from "~/lib/postmark.server";
import { applySecurityHeaders, createNonce } from "~/lib/security-headers";
import { createSupabaseClient } from "~/lib/supabase.server";
import { type ProtectBucket, verifyTurnstileSubmission } from "~/lib/turnstile.server";

function optionalEnv(key: string): string | null {
  const value = (env as unknown as Record<string, string | undefined>)[key]?.trim();
  return value ? value : null;
}

function clientIpOf(request: Request): string {
  return (
    request.headers.get("CF-Connecting-IP") ??
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/**
 * Root middleware, and the only app module that imports `cloudflare:workers`.
 * Opens Postgres lazily through Hyperdrive, verifies the Supabase SSR session cookie,
 * tags authenticated writes with `app.actor`, attaches session cookies and security headers,
 * and closes the database client after the response via `waitUntil`.
 */
export const servicesMiddleware: MiddlewareFunction<Response> = async (
  { request, context },
  next,
) => {
  const cookieHeaders = new Headers();
  const supabaseUrl = optionalEnv("SUPABASE_URL");
  const supabasePublishableKey = optionalEnv("SUPABASE_PUBLISHABLE_KEY");
  const turnstileSiteKey = optionalEnv("TURNSTILE_SITE_KEY");
  const turnstileSecretKey = optionalEnv("TURNSTILE_SECRET_KEY");
  const emailFrom = optionalEnv("EMAIL_FROM") ?? "Lume Network <admin@lumenetwork.org>";
  const contactEmail = optionalEnv("CONTACT_EMAIL") ?? "admin@lumenetwork.org";
  const postmarkServerToken = optionalEnv("POSTMARK_SERVER_TOKEN");
  const postmarkWebhookAuth = optionalEnv("POSTMARK_WEBHOOK_AUTH");

  const supabase =
    supabaseUrl && supabasePublishableKey
      ? createSupabaseClient(request, cookieHeaders, {
          url: supabaseUrl,
          publishableKey: supabasePublishableKey,
        })
      : null;

  let viewer: Viewer = null;
  if (supabase) {
    try {
      const { data } = await supabase.auth.getClaims();
      if (data) viewer = { userId: data.claims.sub, email: data.claims.email ?? null };
    } catch {
      viewer = null;
    }
  }

  const nonce = createNonce();
  let sql: ReturnType<typeof createDb> | undefined;
  let tx: Db | undefined;
  const connection = () => (sql ??= createDb(env.HYPERDRIVE.connectionString));
  const db = () => tx ?? connection();

  let accessPromise: Promise<ViewerAccess> | undefined;
  const access = () =>
    (accessPromise ??= viewer ? getViewerAccess(db(), viewer) : Promise.resolve(VISITOR_ACCESS));

  const verifyTurnstile = (token: unknown, bucket: ProtectBucket = "form") =>
    verifyTurnstileSubmission({
      clientAddress: clientIpOf(request),
      token,
      bucket,
      expectedHostname: new URL(request.url).hostname,
      config: {
        siteKey: turnstileSiteKey,
        secretKey: turnstileSecretKey,
        limiter: bucket === "auth" ? env.AUTH_LIMITER : env.FORM_LIMITER,
      },
    });

  // Callers such as sign-up's admin notification carry on when a send fails, so every failure is
  // logged here, where Workers Logs can show it.
  const sendEmail = async (message: Omit<PostmarkMessage, "from"> & { from?: string }) => {
    const result = await sendPostmarkEmail(
      { ...message, from: message.from ?? emailFrom },
      { serverToken: postmarkServerToken, allowDevOutbox: import.meta.env.DEV },
    );
    if (!result.ok) console.error(describeSendFailure(result, message));
    return result;
  };

  context.set(servicesContext, {
    supabase,
    viewer,
    db,
    access,
    media: env.MEDIA,
    verifyTurnstile,
    recordAuthEvent: authEventRecorder(db),
    sendEmail,
    settings: {
      googleSignInEnabled: optionalEnv("GOOGLE_SIGN_IN_ENABLED") === "true",
      turnstileSiteKey,
      emailFrom,
      contactEmail,
      postmarkWebhookAuth,
      postmarkConfigured: Boolean(postmarkServerToken),
    },
    nonce,
  });

  try {
    const response =
      viewer && request.method !== "GET" && request.method !== "HEAD"
        ? await asActor(connection(), viewer.userId, async (t) => {
            tx = t;
            try {
              return await next();
            } finally {
              tx = undefined;
            }
          })
        : await next();

    for (const cookie of cookieHeaders.getSetCookie()) {
      response.headers.append("Set-Cookie", cookie);
    }
    cookieHeaders.forEach((value, key) => {
      if (key.toLowerCase() !== "set-cookie") response.headers.set(key, value);
    });
    applySecurityHeaders(response.headers, {
      nonce,
      supabaseUrl: supabaseUrl ?? undefined,
      turnstileEnabled: Boolean(turnstileSiteKey && turnstileSecretKey),
      csp: !import.meta.env.DEV,
    });
    return response;
  } finally {
    if (sql) waitUntil(sql.end());
  }
};

/** Route middleware requiring any signed-in account. */
export const requireViewer: MiddlewareFunction<Response> = ({ context }) => {
  if (!context.get(servicesContext).viewer) throw redirect("/sign-in");
};

/** Route middleware requiring an active claimed, invited, or approved member account. */
export const requireActiveMember: MiddlewareFunction<Response> = async ({ context }) => {
  const services = context.get(servicesContext);
  if (!services.viewer) throw redirect("/sign-in");
  const access = await services.access();
  if (access.status === "deactivated") throw redirect("/deactivated");
  if (access.hasUnclaimedArchive) throw redirect("/claim");
  if (access.status === "pending") throw redirect("/pending");
  if (access.status !== "active") throw redirect("/sign-in");
};

/** Route middleware requiring an active member who has completed onboarding. */
export const requireOnboardedMember: MiddlewareFunction<Response> = async ({ context }) => {
  const services = context.get(servicesContext);
  if (!services.viewer) throw redirect("/sign-in");
  const access = await services.access();
  if (access.status === "deactivated") throw redirect("/deactivated");
  if (access.hasUnclaimedArchive) throw redirect("/claim");
  if (access.status === "pending") throw redirect("/pending");
  if (access.status !== "active") throw redirect("/sign-in");
  if (access.nextWelcomePath !== "/dashboard") throw redirect(access.nextWelcomePath);
};

/** Route middleware for `/admin/*`, returning 404 to non-admins so routes are not advertised. */
export const requireAdmin: MiddlewareFunction<Response> = async ({ context }) => {
  const services = context.get(servicesContext);
  if (!services.viewer) throw redirect("/sign-in");
  const { status, isAdmin } = await services.access();
  if (status !== "active" || !isAdmin) throw new Response("Not found", { status: 404 });
};
