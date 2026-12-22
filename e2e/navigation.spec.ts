import { expect, test } from "@playwright/test";

test.describe("page loads in workerd", () => {
  test("a slow page load shows the loading bar until the page arrives", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html[data-hydrated]")).toBeAttached();

    // Hold the next page's data back, as a slow phone connection would.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/about.data*", async (route) => {
      await held;
      await route.continue();
    });

    await page.getByRole("link", { name: "About" }).first().click();
    const bar = page.getByRole("progressbar", { name: "Loading page" });
    await expect(bar).toBeVisible();

    release();
    await expect(page).toHaveURL("/about");
    await expect(bar).toHaveCount(0);
  });

  test("a link whose page code a deploy removed still arrives at its page", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html[data-hydrated]")).toBeAttached();

    // A deploy replaced the build: the page's code file this tab knows of is gone, once.
    let removed = 0;
    await page.route(/\/assets\/sign-in-[^/]+\.js$/, async (route) => {
      if (removed++ === 0) return route.fulfill({ status: 404, body: "" });
      return route.continue();
    });

    await page.getByRole("link", { name: "Sign in" }).first().click();
    await expect(page).toHaveURL("/sign-in");
    await expect(page.getByRole("heading", { name: "Lume member sign in" })).toBeVisible();
    expect(removed).toBeGreaterThan(0);
  });

  test("a tab that learns of a deploy offers Reload and loads its next page whole", async ({ page }) => {
    await page.clock.install();
    await page.route("**/version?*", (route) => route.fulfill({ json: { build: "2099-01-01T00:00:00.000Z" } }));
    await page.goto("/");
    await expect(page.locator("html[data-hydrated]")).toBeAttached();

    // Coming back to the tab after the 10 minutes between checks asks /version.
    await page.clock.fastForward("11:00");
    // A string, since the e2e TypeScript config has no browser types.
    await page.evaluate("window.dispatchEvent(new Event('focus'))");
    await expect(page.getByRole("status").filter({ hasText: "A new version of the Lume app is ready." })).toBeVisible();

    const documentLoad = page.waitForRequest((r) => r.resourceType() === "document" && new URL(r.url()).pathname === "/about");
    await page.getByRole("link", { name: "About" }).first().click();
    await documentLoad;
    await expect(page).toHaveURL("/about");
  });

  test("an error on a replaced build reloads the page by itself, but only once", async ({ page }) => {
    await page.route("**/version?*", (route) => route.fulfill({ json: { build: "2099-01-01T00:00:00.000Z" } }));
    await page.route(/\/(about|contact)\.data/, (route) => route.fulfill({ status: 500, body: "" }));
    const documents: string[] = [];
    page.on("request", (r) => {
      if (r.resourceType() === "document" && r.frame() === page.mainFrame()) documents.push(new URL(r.url()).pathname);
    });
    await page.goto("/");
    await expect(page.locator("html[data-hydrated]")).toBeAttached();

    await page.getByRole("link", { name: "About" }).first().click();
    await expect(page.getByRole("heading", { name: "A global forum for members" })).toBeVisible();
    await expect(page.locator("html[data-hydrated]")).toBeAttached();
    expect(documents).toEqual(["/", "/about"]);

    // The same build again, as when a deploy hasn't reached every server: the member decides.
    await page.getByRole("link", { name: "Contact" }).first().click();
    await expect(page.getByRole("button", { name: "Reload" }).first()).toBeVisible();
    expect(documents).toEqual(["/", "/about"]);
  });

  test("an error after sending a form on a replaced build waits for the member to reload", async ({ page }) => {
    await page.route("**/version?*", (route) => route.fulfill({ json: { build: "2099-01-01T00:00:00.000Z" } }));
    await page.goto("/contact");
    await expect(page.locator("html[data-hydrated]")).toBeAttached();
    await page.route("**/contact.data*", (route) => route.fulfill({ status: 500, body: "" }));

    await page.getByPlaceholder("First Name *").fill("E2E");
    await page.getByPlaceholder("Last Name *").fill("Tester");
    await page.getByPlaceholder("Email *").fill("e2e-stale@example.org");
    await page.getByPlaceholder("Message *").fill("Never sent.");
    await page.getByRole("button", { name: "Submit" }).click();

    await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
    await expect(page.getByText("this page is still running the old one")).toBeVisible();
  });

  test("/version reports the live build", async ({ request }) => {
    const res = await request.get("/version?build=old");
    expect(res.headers()["cache-control"]).toBe("no-store");
    expect(await res.json()).toEqual({ build: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) });
  });
});
