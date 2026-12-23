import { expect, type Page, test } from "@playwright/test";

import { localAccounts } from "./accounts";

/** The Network Map and the Desire Map, which need a browser to pan, zoom and drag. */
test.describe("the members' maps in workerd", () => {
  const { sql, unique, address, addMember, signIn, cleanUp } = localAccounts();
  const email = address("mapper");
  const peerName = `Pia ${unique}`;
  let userId = "";
  let peerId = "";

  test.beforeAll(async () => {
    userId = await addMember(email, "Mo", "Mapper");
    peerId = await addMember(address("peer"), "Pia", unique);
  });

  test.afterAll(async () => {
    await sql`delete from public.desires where author_id = ${userId}`;
    await cleanUp();
  });

  /** The Network Map, the box it's drawn in, and where the middle of someone's circle is now. */
  async function mapWithPerson(page: Page, name: string) {
    const map = page.getByRole("img", { name: "Interactive Lume Network Map" });
    const circle = map.locator("g", { has: page.getByText(name, { exact: true }) }).last().locator("circle").first();
    const middle = async () => {
      const box = (await circle.boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    return { map, middle, frame: (await map.boundingBox())! };
  }

  test("scrolling over the Network Map zooms it and leaves the page where it is", async ({ page }) => {
    // Short enough that the page itself could scroll.
    await page.setViewportSize({ width: 1200, height: 500 });
    await signIn(page.request, email);
    await page.goto("/network");
    const map = page.getByRole("img", { name: "Interactive Lume Network Map" });
    await map.hover();
    const zoom = () => map.locator("> g").getAttribute("transform");
    const before = { scroll: await page.evaluate("window.scrollY"), zoom: await zoom() };

    await page.mouse.wheel(0, 200);
    await expect.poll(zoom).not.toBe(before.zoom);
    expect(await page.evaluate("window.scrollY")).toBe(before.scroll);
  });

  test("a dragged person stays under the pointer", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signIn(page.request, email);
    await page.goto("/network");
    const { middle, frame } = await mapWithPerson(page, "Mo Mapper");
    const to = { x: frame.x + frame.width * 0.8, y: frame.y + frame.height * 0.3 };

    const from = await middle();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    const dropped = await middle();
    expect(Math.abs(dropped.x - to.x)).toBeLessThan(5);
    expect(Math.abs(dropped.y - to.y)).toBeLessThan(5);

    // Let go outside the map, they stay put when the pointer comes back.
    await page.mouse.move(to.x, frame.y - 40, { steps: 3 });
    await page.mouse.up();
    await page.mouse.move(from.x, from.y, { steps: 3 });
    const left = await middle();
    expect(Math.hypot(left.x - from.x, left.y - from.y)).toBeGreaterThan(60);
  });

  test("a member logs a connection from the map", async ({ page }) => {
    await signIn(page.request, email);
    await page.goto("/network");
    await page.getByRole("img", { name: "Interactive Lume Network Map" }).getByText(peerName.slice(0, 20)).click();
    const panel = page.getByLabel("Selected network node details");
    await expect(panel.getByRole("heading", { name: peerName })).toBeVisible();

    await panel.getByRole("button", { name: "Log connection" }).click();
    await panel.getByLabel("Close ongoing collaborator / peer").check();
    await panel.getByLabel("How are we connected?").fill("Practice pod");
    await panel.getByRole("button", { name: "Save connection" }).click();

    await expect(page.getByText("Connection saved on the map.")).toBeVisible();
    await expect(panel.getByText("Level 4/4")).toBeVisible();
    const saved = await sql`select strength, reason from public.connections where source_profile_id = ${userId} and target_profile_id = ${peerId}`;
    expect(saved).toEqual([{ strength: 4, reason: "Practice pod" }]);
  });

  test("a member posts a desire, +1s it, drags it and comments on it", async ({ page }) => {
    await signIn(page.request, email);
    await page.goto("/desires");
    await page.getByRole("button", { name: "Post a desire" }).click();
    await page.getByLabel("Title").fill(`A wish ${unique}`);
    await page.getByRole("button", { name: "Put it on the wall" }).click();

    // Its drawer opens once it's saved.
    const drawer = page.getByLabel("Desire details");
    await expect(drawer.getByRole("heading", { name: `A wish ${unique}` })).toBeVisible();
    await drawer.getByRole("button", { name: `+1 A wish ${unique}` }).click();
    await expect(drawer.getByText("Supporters (1)")).toBeVisible();
    await drawer.getByLabel("Add a comment").fill("Count me in");
    await drawer.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(drawer.getByText("Comments (1)")).toBeVisible();

    const place = async () => (await sql`select pos_x, pos_y from public.desires where title = ${`A wish ${unique}`}`)[0]!;
    const before = await place();
    const note = page.getByRole("button", { name: `Desire: A wish ${unique}` });
    const box = (await note.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + 48, { steps: 4 });
    await page.mouse.up();
    await expect.poll(place).not.toEqual(before);

    // After another desire is posted, this one can be opened again and stays open.
    await page.getByRole("button", { name: "Post a desire" }).click();
    await page.getByLabel("Title").fill(`Another ${unique}`);
    await page.getByRole("button", { name: "Put it on the wall" }).click();
    await expect(drawer.getByRole("heading", { name: `Another ${unique}` })).toBeVisible();
    await note.press("Enter");
    await expect(drawer.getByRole("heading", { name: `A wish ${unique}` })).toBeVisible();
    await drawer.getByLabel("Add a comment").fill("Still in");
    await drawer.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(drawer.getByText("Comments (2)")).toBeVisible();
  });
});
