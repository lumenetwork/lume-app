import { expect, test } from "@playwright/test";

import { localAccounts } from "./accounts";

/** Finding someone in the Directory and logging how the viewer knows them. */
test.describe("the Directory in workerd", () => {
  const { sql, unique, address, addMember, signIn, cleanUp } = localAccounts();
  const email = address("searcher");
  const organization = `Kestrel Institute ${unique}`;

  test.beforeAll(async () => {
    await addMember(email, "Sam", "Searcher");
    const peerId = await addMember(address("found"), "Fay", unique);
    await sql`update public.profiles set location = 'Reykjavik', country_code = 'IS' where id = ${peerId}`;
    const [org] = await sql`insert into public.organizations (slug, name) values (${`kestrel-${unique}`}, ${organization}) returning id`;
    await sql`insert into public.profile_organizations (profile_id, organization_id, role_title) values (${peerId}, ${org!.id}, 'Faculty')`;
  });

  test.afterAll(async () => {
    await sql`delete from public.organizations where name = ${organization}`;
    await cleanUp();
  });

  test("finds a member by country, shows more about them, and logs a connection", async ({ page }) => {
    await signIn(page.request, email);
    await page.goto("/directory");
    await expect(page.locator("html[data-hydrated]")).toBeAttached();
    await page.getByLabel("Search directory").fill("Iceland");
    const card = page.getByRole("article").filter({ hasText: `Fay ${unique}` });
    await expect(card).toContainText("Reykjavik");
    await expect(page.getByRole("article")).toHaveCount(await page.getByRole("article").filter({ hasText: "Reykjavik" }).count());

    // The page already has everyone, so it doesn't ask the server for them again.
    const asked: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "GET" && new URL(r.url()).pathname === "/directory.data") asked.push(r.url());
    });
    await card.getByRole("button", { name: "Quick view & connect" }).click();
    const panel = page.getByLabel("Member details");
    await expect(panel).toContainText(`${organization} — Faculty`);
    expect(asked).toEqual([]);
    await panel.getByRole("button", { name: "Log connection" }).click();
    await panel.getByLabel("Collaborate or talk monthly").check();
    await panel.getByRole("button", { name: "Save connection" }).click();

    await expect(page.getByText("Connection saved.")).toBeVisible();
    await expect(card).toContainText("Connected (3/4)");
    await expect(panel.getByRole("button", { name: "Update connection" })).toBeVisible();
  });

  test("lists organizations, and opens their members", async ({ page }) => {
    await signIn(page.request, email);
    await page.goto("/directory");
    await page.getByRole("button", { name: /^Organizations/ }).click();
    await page.getByLabel("Search directory").fill(organization);
    await page.getByRole("button", { name: `Fay ${unique} · Faculty` }).click();
    await expect(page.getByLabel("Member details").getByRole("heading")).toHaveText(`Fay ${unique}`);
  });
});
