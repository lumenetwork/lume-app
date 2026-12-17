import { expect, test } from "@playwright/test";

test.describe("M2 auth, claiming, invites, and onboarding gates in workerd", () => {
  test("protected member and onboarding routes redirect signed-out visitors to /sign-in", async ({
    request,
  }) => {
    for (const path of [
      "/dashboard",
      "/directory",
      "/network",
      "/desires",
      "/calendar",
      "/events/new",
      "/events/00000000-0000-4000-8000-000000000001",
      "/events/00000000-0000-4000-8000-000000000001/edit",
      "/invites",
      "/settings/profile",
      "/settings/account",
      "/members/00000000-0000-4000-8000-000000000001",
      "/welcome",
      "/pending",
    ]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(302);
      expect(res.headers()["location"]).toBe("/sign-in");
    }

    const uploadRes = await request.post("/upload/photo", { maxRedirects: 0 });
    expect(uploadRes.status()).toBe(302);
    expect(uploadRes.headers()["location"]).toBe("/sign-in");

    const desirePost = await request.post("/desires", { maxRedirects: 0, form: { intent: "vote" } });
    expect(desirePost.status()).toBe(302);
    expect(desirePost.headers()["location"]).toBe("/sign-in");
  });

  test("ICS feeds refuse missing or malformed tokens without a session", async ({ request }) => {
    for (const path of ["/calendar.ics", "/calendar.ics?token=nope", "/calendar/my/nope.ics", "/calendar/my/..%2F..%2Fetc.ics"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(404);
      expect(await res.text(), path).not.toContain("BEGIN:VCALENDAR");
    }
  });

  test("sign-in, claim, join, and cold application routes render without PayPal or password UI", async ({
    page,
  }) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: "Sign in to the members’ area" })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);

    await page.goto("/claim");
    await expect(page.getByRole("heading", { name: "Claim your Lume account" })).toBeVisible();

    await page.goto("/join?invite=NOTVALID00");
    await expect(page.getByRole("heading", { name: "This invitation isn't active" })).toBeVisible();

    await page.goto("/sign-up");
    await expect(page.getByRole("heading", { name: "Join the Lume Network" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("PayPal");
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await expect(page.getByRole("checkbox")).toBeVisible();
  });
});
