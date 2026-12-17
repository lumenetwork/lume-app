/**
 * Security headers on every response (docs/strategy-security.md → How access works). Routes that
 * set their own value, such as the sandboxing CSP on uploaded media, keep it.
 */

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  // No other site may frame the app, so it can't hide the app under a decoy and steal clicks.
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  // Voice notes record from the microphone; nothing uses the camera or location.
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(self)",
  "Cross-Origin-Opener-Policy": "same-origin",
  // Without includeSubDomains, so it never binds unrelated subdomains.
  "Strict-Transport-Security": "max-age=31536000",
};

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export type CspOptions = {
  nonce: string;
  supabaseUrl?: string;
  turnstileEnabled?: boolean;
};

/**
 * The content security policy for an HTML response. Scripts run only from the app's own address
 * or inline with this response's nonce (`app/entry.server.tsx`), plus Cloudflare Turnstile when
 * enabled. Embedded frames allow YouTube (`youtube-nocookie.com`) for Lume's public intro and
 * founders videos, plus Turnstile widgets when enabled.
 */
export function contentSecurityPolicy({ nonce, supabaseUrl, turnstileEnabled = false }: CspOptions): string {
  const supabaseOrigin = originOf(supabaseUrl);
  const scriptTargets = ["'self'", `'nonce-${nonce}'`];
  const frameTargets = ["https://www.youtube-nocookie.com"];
  const connectTargets = ["'self'"];
  const formTargets = ["'self'"];

  if (turnstileEnabled) {
    scriptTargets.push("https://challenges.cloudflare.com");
    frameTargets.push("https://challenges.cloudflare.com");
    connectTargets.push("https://challenges.cloudflare.com");
  }
  if (supabaseOrigin) {
    formTargets.push(supabaseOrigin, "https://accounts.google.com");
  }

  return [
    "default-src 'self'",
    `script-src ${scriptTargets.join(" ")}`,
    // React writes style attributes into the server-rendered page.
    "style-src 'self' 'unsafe-inline'",
    // blob: shows a photo in the cropper before upload; https: covers YouTube thumbnails.
    "img-src 'self' data: blob: https:",
    `frame-src ${frameTargets.join(" ")}`,
    `connect-src ${connectTargets.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    `form-action ${formTargets.join(" ")}`,
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Adds security headers that a response doesn't already carry, so route-specific policies (such as
 * `/media/:key`'s sandbox CSP) win. `csp` stays off in Vite dev where HMR uses inline scripts.
 */
export function applySecurityHeaders(
  headers: Headers,
  options: CspOptions & { csp: boolean },
): void {
  const values: Record<string, string> = { ...SECURITY_HEADERS };
  if (options.csp) values["Content-Security-Policy"] = contentSecurityPolicy(options);
  for (const [name, value] of Object.entries(values)) {
    if (!headers.has(name)) headers.set(name, value);
  }
}

/** A fresh cryptographic nonce for one response's inline scripts. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
