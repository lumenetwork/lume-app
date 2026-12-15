import { expect, test } from "@playwright/test";

test.describe("M2 auth, claiming, invites, and onboarding gates in workerd", () => {
  test("protected member and onboarding routes redirect signed-out visitors to /sign-in", async ({
    request,
  }) => {
    for (const path of ["/dashboard", "/invites", "/settings/account", "/welcome", "/pending"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(302);
      expect(res.headers()["location"]).toBe("/sign-in");
    }
  });

  test("sign-in, claim, join, and cold application routes render without PayPal or password UI", async ({
    page,
  }) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: "Sign in to Lume Network" })).toBeVisible();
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
