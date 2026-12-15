import { describe, expect, test } from "vitest";

import { applySecurityHeaders, contentSecurityPolicy, createNonce, SECURITY_HEADERS } from "./security-headers";

describe("createNonce", () => {
  test("returns unique base64 strings across calls", () => {
    const a = createNonce();
    const b = createNonce();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(20);
  });
});

describe("contentSecurityPolicy", () => {
  test("includes nonce, YouTube nocookie frame-src, and excludes Turnstile by default", () => {
    const csp = contentSecurityPolicy({ nonce: "abc123" });
    expect(csp).toContain("script-src 'self' 'nonce-abc123'");
    expect(csp).toContain("frame-src https://www.youtube-nocookie.com");
    expect(csp).toContain("form-action 'self'");
    expect(csp).not.toContain("challenges.cloudflare.com");
  });

  test("adds Turnstile and Supabase/Google OAuth origins when configured", () => {
    const csp = contentSecurityPolicy({
      nonce: "xyz",
      supabaseUrl: "https://qeqgrbrmwoumfsxzemjw.supabase.co/auth/v1",
      turnstileEnabled: true,
    });
    expect(csp).toContain("script-src 'self' 'nonce-xyz' https://challenges.cloudflare.com");
    expect(csp).toContain("frame-src https://www.youtube-nocookie.com https://challenges.cloudflare.com");
    expect(csp).toContain("connect-src 'self' https://challenges.cloudflare.com");
    expect(csp).toContain("form-action 'self' https://qeqgrbrmwoumfsxzemjw.supabase.co https://accounts.google.com");
  });

  test("ignores an invalid supabaseUrl without throwing", () => {
    const csp = contentSecurityPolicy({ nonce: "n1", supabaseUrl: "not-a-url" });
    expect(csp).toContain("form-action 'self'");
    expect(csp).not.toContain("accounts.google.com");
  });
});

describe("applySecurityHeaders", () => {
  test("sets default security headers and preserves route-overridden CSP", () => {
    const headers = new Headers({
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    applySecurityHeaders(headers, { nonce: "n1", csp: true });

    expect(headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(headers.get(name)).toBe(value);
    }
  });

  test("omits CSP when csp is false", () => {
    const headers = new Headers();
    applySecurityHeaders(headers, { nonce: "n1", csp: false });
    expect(headers.has("Content-Security-Policy")).toBe(false);
    expect(headers.get("X-Frame-Options")).toBe("DENY");
  });
});
