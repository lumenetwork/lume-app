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
});
