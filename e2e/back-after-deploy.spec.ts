import { expect, test } from "@playwright/test";

// Chrome keeps a page someone leaves in memory and shows it again on Back (the back/forward cache).
// Playwright turns that off unless told not to, and the headless shell it uses by default doesn't
// have it, so this runs in full Chromium.
test.use({ channel: "chromium", launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] } });

test("Back after a deploy returns to the page, not an error", async ({ page }) => {
  // Until a page loads whole, the server tells the tab that a deploy replaced its route list.
  let deployed = true;
  await page.route("**/__manifest?*", (route) =>
    deployed ? route.fulfill({ status: 204, headers: { "X-Remix-Reload-Document": "true" } }) : route.continue(),
  );
  await page.goto("/");
  await expect(page.locator("html[data-hydrated]")).toBeAttached();

  const wholeLoad = page.waitForRequest((r) => r.resourceType() === "document" && new URL(r.url()).pathname === "/about");
  await page.getByRole("link", { name: "About" }).first().click();
  await wholeLoad;
  deployed = false;
  await expect(page).toHaveURL("/about");
  await expect(page.locator("html[data-hydrated]")).toBeAttached();

  // React Router gives up on the page it was leaving after 5 seconds, which mustn't show either.
  await page.waitForTimeout(5_500);
  const historyLength = await page.evaluate("history.length");
  const reload = page.waitForRequest((r) => r.resourceType() === "document" && new URL(r.url()).pathname === "/", { timeout: 5_000 });
  // Strings, since the e2e TypeScript config has no browser types.
  await page.evaluate("history.back()");
  await reload;
  await expect(page).toHaveURL("/");
  await expect(page.locator("html[data-hydrated]")).toBeAttached();
  await expect(page.getByRole("heading", { name: "Oops!" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "for Adult Development" })).toBeVisible();
  // A page Chrome hadn't kept would arrive as "back_forward", and this would test nothing.
  expect(await page.evaluate(`performance.getEntriesByType("navigation")[0].type`)).toBe("reload");
  // Forward still leads to the page they came back from.
  expect(await page.evaluate("history.length")).toBe(historyLength);
  await page.evaluate("history.forward()");
  await expect(page).toHaveURL("/about");
});
