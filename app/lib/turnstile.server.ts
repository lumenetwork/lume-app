/**
 * Spam and abuse protection for public forms (Contact, Sign-Up, etc.).
 * Fails closed whenever Turnstile keys are missing, except when Cloudflare's documented
 * always-pass test secret is configured for offline local previews and tests.
 */
import { describeError } from "~/lib/log-error";

export const TEST_TURNSTILE_SITE_KEY = "1x00000000000000000000AA";
export const TEST_TURNSTILE_SECRET = "1x0000000000000000000000000000000AA";

export type ProtectBucket = "form" | "auth";

export type TurnstileCheckResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

export type TurnstileConfig = {
  siteKey: string | null;
  secretKey: string | null;
  limiter?: RateLimit | null;
};

type SiteverifyResponse = {
  success: boolean;
  "error-codes"?: string[];
  /** The hostname of the page where the visitor earned the token. */
  hostname?: string;
};

const NOT_PASSED = "The verification didn't pass. Please try again.";

const refuse = (status: number, error: string): TurnstileCheckResult => ({ ok: false, status, error });

function turnstileFailureMessage(errorCodes: string[] | undefined): string {
  const codes = new Set(errorCodes ?? []);
  if (codes.has("timeout-or-duplicate") || codes.has("invalid-input-response")) {
    return "The verification expired or was already used. Please try again.";
  }
  if (codes.has("missing-input-response") || codes.has("invalid-input-secret")) {
    return "Please complete the verification and try again.";
  }
  return NOT_PASSED;
}

/** Cloudflare's verdict on a token, or null, with the cause logged, when it can't be had. */
async function siteverify(fields: Record<string, string>, fetchFn: typeof fetch): Promise<SiteverifyResponse | null> {
  try {
    const res = await fetchFn("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams(fields),
    });
    if (res.ok) return (await res.json()) as SiteverifyResponse;
    console.error({ turnstile: "unavailable", status: res.status });
    return null;
  } catch (error) {
    console.error({ turnstile: "unavailable", error: describeError(error) });
    return null;
  }
}

/**
 * Checks a form's Turnstile token. A token passes only if Cloudflare accepts it and it was earned
 * on `expectedHostname`, the hostname the form was submitted to. The widget also allows
 * `localhost`, so without that check a token earned on someone's own machine would pass on
 * lumenetwork.org.
 */
export async function verifyTurnstileSubmission(
  {
    clientAddress,
    token,
    bucket = "form",
    expectedHostname,
    config,
  }: {
    clientAddress: string;
    token: unknown;
    bucket?: ProtectBucket;
    expectedHostname: string;
    config: TurnstileConfig;
  },
  fetchFn: typeof fetch = fetch,
): Promise<TurnstileCheckResult> {
  if (config.limiter) {
    const { success } = await config.limiter.limit({
      key: `${bucket}:${clientAddress || "unknown"}`,
    });
    if (!success) {
      return refuse(429, "Too many attempts from this network. Please wait a minute and try again.");
    }
  }

  if (!config.secretKey || !config.siteKey) {
    return refuse(503, "This form isn't switched on yet.");
  }

  if (typeof token !== "string" || token.trim().length === 0) {
    return refuse(400, "Please complete the verification check and try again.");
  }

  if (config.secretKey === TEST_TURNSTILE_SECRET) {
    return { ok: true };
  }

  const result = await siteverify({ secret: config.secretKey, response: token, remoteip: clientAddress }, fetchFn);
  if (!result) return refuse(502, "Verification service is temporarily unavailable. Please try again.");
  if (!result.success) {
    return refuse(400, turnstileFailureMessage(result["error-codes"]));
  }
  if (result.hostname !== expectedHostname) {
    console.warn({ turnstile: "hostname mismatch", tokenHostname: result.hostname, expectedHostname });
    return refuse(400, NOT_PASSED);
  }
  return { ok: true };
}
