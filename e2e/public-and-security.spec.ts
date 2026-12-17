import { expect, test } from "@playwright/test";

test.describe("M0 and M1 bedrock in workerd", () => {
  test("home page hydrates and serves security, CSP nonce, and noindex headers", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);

    const headers = response!.headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-robots-tag"]).toBe("noindex, nofollow");

    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).toContain("frame-src https://www.youtube-nocookie.com");
    expect(csp).toContain("frame-ancestors 'none'");

    await expect(page.locator("html[data-hydrated]")).toBeAttached();
    await expect(page.getByRole("link", { name: "Sign in" }).first()).toHaveAttribute("href", "/sign-in");
  });

  test("CSP generates a distinct nonce per request", async ({ request }) => {
    const first = await request.get("/");
    const second = await request.get("/");
    const extractNonce = (csp: string | undefined) => /'nonce-([^']+)'/.exec(csp ?? "")?.[1];
    const nonceA = extractNonce(first.headers()["content-security-policy"]);
    const nonceB = extractNonce(second.headers()["content-security-policy"]);
    expect(nonceA).toBeTruthy();
    expect(nonceB).toBeTruthy();
    expect(nonceA).not.toBe(nonceB);
  });

  test("public pages load, invalid media keys return 404, and Postmark webhook rejects unauthenticated calls", async ({
    request,
  }) => {
    for (const path of ["/about", "/board-members", "/apply-to-join", "/contact"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
    }

    const badMedia = await request.get("/media/not-a-valid-key");
    expect(badMedia.status()).toBe(404);

    const getWebhook = await request.get("/webhooks/postmark/suppressions");
    expect(getWebhook.status()).toBe(405);

    const postWebhook = await request.post("/webhooks/postmark/suppressions", {
      data: { RecordType: "SubscriptionChange" },
    });
    expect([401, 503]).toContain(postWebhook.status());
  });
});
