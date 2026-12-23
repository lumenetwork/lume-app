import { expect, test } from "@playwright/test";

import { localAccounts } from "./accounts";

/** Editing one's own profile, whose photo, links and organizations are built in the browser. */
test.describe("the profile settings page in workerd", () => {
  const { sql, unique, address, addMember, signIn, cleanUp } = localAccounts();
  const email = address("profile");
  const organization = `Heron Institute ${unique}`;
  const listedOrganization = `Plover Trust ${unique}`;
  let userId = "";

  test.beforeAll(async () => {
    userId = await addMember(email, "Pip", "Profile");
    await sql`update public.profiles set location = 'Leeds', country_code = 'GB', time_zone = 'Europe/London' where id = ${userId}`;
  });

  test.afterAll(async () => {
    await sql`delete from public.organizations where name in ${sql([organization, listedOrganization])}`;
    await sql`delete from public.media_objects where uploader_id = ${userId}`;
    await cleanUp();
  });

  test("a member adds a photo, a link and a new organization, and sees them on their profile", async ({ page }) => {
    await signIn(page.request, email);
    await page.goto("/settings/profile");

    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    await page.getByLabel("Choose photo").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
    await page.getByRole("button", { name: "Use photo" }).click();
    await expect(page.getByRole("img", { name: "Profile avatar preview" })).toBeVisible();

    await page.getByLabel("Link address").fill("https://pip.example.org");
    await page.getByRole("button", { name: "+ Add contact link" }).click();
    await page.getByRole("button", { name: "Remove", exact: true }).last().click();

    await page.getByLabel("Search organizations").fill(organization);
    await page.getByRole("button", { name: "+ Add Organization" }).click();
    await page.getByLabel("Name *", { exact: true }).fill(organization);
    await page.getByRole("button", { name: "Save organization" }).click();
    await page.getByLabel("Role or relationship").fill("Founder");

    await page.getByRole("button", { name: "Save profile & survey" }).first().click();
    await expect(page.getByText("Profile and survey responses saved.")).toBeVisible();

    await page.goto(`/members/${userId}`);
    await expect(page.getByRole("img", { name: "Pip Profile" })).toBeVisible();
    await expect(page.getByText(organization)).toBeVisible();
    await expect(page.getByText("· Founder")).toBeVisible();
    await expect(page.getByRole("link", { name: "Website" })).toHaveAttribute("href", "https://pip.example.org/");
  });

  test("a half-written new organization survives closing it and adding another", async ({ page }) => {
    await sql`insert into public.organizations (name, slug) values (${listedOrganization}, ${`plover-${unique}`})`;
    await signIn(page.request, email);
    await page.goto("/settings/profile");

    const name = page.getByLabel("Name *", { exact: true });
    await page.getByRole("button", { name: "+ Add Organization" }).click();
    await name.fill("Half a name");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(name).toBeHidden();
    await page.getByRole("button", { name: "+ Add Organization" }).click();
    await expect(name).toHaveValue("Half a name");

    await page.getByLabel("Search organizations").fill(listedOrganization);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText(listedOrganization).locator("..").getByRole("button", { name: "Remove" })).toBeVisible();
    await expect(name).toHaveValue("Half a name");
  });
});
