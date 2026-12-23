import { describe, expect, test, vi } from "vitest";

import {
  TEST_TURNSTILE_SECRET,
  TEST_TURNSTILE_SITE_KEY,
  verifyTurnstileSubmission,
} from "./turnstile.server";

describe("verifyTurnstileSubmission", () => {
  test("fails closed with 503 when Turnstile keys are missing", async () => {
    const result = await verifyTurnstileSubmission({
      clientAddress: "203.0.113.10",
      expectedHostname: "lumenetwork.org",
      token: "some-token",
      config: { siteKey: null, secretKey: null },
    });
    expect(result).toEqual({
      ok: false,
      status: 503,
      error: "This form isn't switched on yet.",
    });
  });

  test("returns 429 when rate limiter rejects", async () => {
    const limiter = { limit: vi.fn().mockResolvedValue({ success: false }) } as unknown as RateLimit;
    const result = await verifyTurnstileSubmission({
      clientAddress: "203.0.113.10",
      expectedHostname: "lumenetwork.org",
      token: "some-token",
      bucket: "auth",
      config: { siteKey: TEST_TURNSTILE_SITE_KEY, secretKey: TEST_TURNSTILE_SECRET, limiter },
    });
    expect(limiter.limit).toHaveBeenCalledWith({ key: "auth:203.0.113.10" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(429);
  });

  test("returns 400 when token is missing", async () => {
    const result = await verifyTurnstileSubmission({
      clientAddress: "203.0.113.10",
      expectedHostname: "lumenetwork.org",
      token: "",
      config: { siteKey: TEST_TURNSTILE_SITE_KEY, secretKey: TEST_TURNSTILE_SECRET },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
  });

  test("short-circuits without network call when test secret is configured", async () => {
    const fetchMock = vi.fn();
    const result = await verifyTurnstileSubmission(
      {
        clientAddress: "127.0.0.1",
        expectedHostname: "localhost",
        token: "test-token",
        config: { siteKey: TEST_TURNSTILE_SITE_KEY, secretKey: TEST_TURNSTILE_SECRET },
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(result).toEqual({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("verifies live token with Cloudflare siteverify and handles timeout-or-duplicate", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, hostname: "lumenetwork.org" }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, "error-codes": ["timeout-or-duplicate"] }), { status: 200 }),
      );

    const okResult = await verifyTurnstileSubmission(
      {
        clientAddress: "203.0.113.10",
      expectedHostname: "lumenetwork.org",
        token: "live-token",
        config: { siteKey: "live-site", secretKey: "live-secret" },
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(okResult).toEqual({ ok: true });

    const expiredResult = await verifyTurnstileSubmission(
      {
        clientAddress: "203.0.113.10",
      expectedHostname: "lumenetwork.org",
        token: "reused-token",
        config: { siteKey: "live-site", secretKey: "live-secret" },
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(expiredResult).toEqual({
      ok: false,
      status: 400,
      error: "The verification expired or was already used. Please try again.",
    });
  });

  test.each([
    ["can't be reached", async () => { throw new TypeError("Network connection lost."); }, { error: expect.objectContaining({ message: "Network connection lost." }) }],
    ["is failing", async () => new Response("", { status: 503 }), { status: 503 }],
  ])("asks the visitor to try again when Cloudflare %s, and logs why", async (_, answer, cause) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await verifyTurnstileSubmission(
      {
        clientAddress: "203.0.113.10",
        expectedHostname: "lumenetwork.org",
        token: "live-token",
        config: { siteKey: "live-key", secretKey: "live-secret" },
      },
      answer as typeof fetch,
    );
    expect(result).toEqual({
      ok: false,
      status: 502,
      error: "Verification service is temporarily unavailable. Please try again.",
    });
    expect(logged).toHaveBeenCalledWith({ turnstile: "unavailable", ...cause });
    logged.mockRestore();
  });

  test("rejects a token earned on another hostname, such as localhost", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ success: true, hostname: "localhost" }), { status: 200 }));

    const result = await verifyTurnstileSubmission(
      {
        clientAddress: "203.0.113.10",
        expectedHostname: "lumenetwork.org",
        token: "token-from-localhost",
        config: { siteKey: "live-site", secretKey: "live-secret" },
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(result).toEqual({ ok: false, status: 400, error: "The verification didn't pass. Please try again." });
  });
});
