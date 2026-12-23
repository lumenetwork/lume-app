import { expect, type Page, test } from "@playwright/test";

import { localAccounts } from "./accounts";

type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The Network Map and the Desire Map, which need a browser to pan, zoom and drag. */
test.describe("the members' maps in workerd", () => {
  const { sql, unique, address, addMember, signIn, cleanUp } = localAccounts();
  const email = address("mapper");
  const peerName = `Pia ${unique}`;
  const organizationName = `Curlew Lab ${unique}`;
  let userId = "";
  let peerId = "";

  test.beforeAll(async () => {
    userId = await addMember(email, "Mo", "Mapper");
    peerId = await addMember(address("peer"), "Pia", unique);
  });

  test.afterAll(async () => {
    await sql`delete from public.desires where author_id = ${userId}`;
    await sql`delete from public.organizations where name = ${organizationName}`;
    await cleanUp();
  });

  /**
   * Someone (or an organization) on the Network Map, by the start of their name: where the middle of
   * their circle is now, and `press` to put the mouse down on it. `frame` is the box the map is in.
   */
  async function onMap(page: Page, name: string) {
    // Tall enough for the whole map: the mouse can't press what's below the window.
    await page.setViewportSize({ width: 1280, height: 1100 });
    await expect(page.locator("html[data-hydrated]")).toBeAttached();
    // People without connections are on an outer ring, which can start out of view.
    for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Zoom out" }).click();
    const map = page.getByRole("img", { name: "Interactive Lume Network Map" });
    const node = map.locator("g", { has: page.getByText(name) }).last();
    const middle = async () => {
      const box = (await node.locator("circle").first().boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    async function press() {
      // Someone else's name can lie across a circle, so find a part of this one that shows.
      const spot = await node.evaluate((element) => {
        const { x, y, width, height } = element.querySelector("circle")!.getBoundingClientRect();
        const steps = [0.5, 0.35, 0.65, 0.2, 0.8];
        const spots = steps.flatMap((down) => steps.map((across) => ({ x: x + width * across, y: y + height * down })));
        return spots.find((at) => element.contains(element.ownerDocument.elementFromPoint(at.x, at.y)));
      });
      await page.mouse.move(spot!.x, spot!.y);
      await page.mouse.down();
    }
    return { map, middle, press, frame: (await map.boundingBox())! };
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
    const { middle, press, frame } = await onMap(page, "Mo Mapper");
    const to = { x: frame.x + frame.width * 0.8, y: frame.y + frame.height * 0.3 };

    const from = await middle();
    await press();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await expect.poll(async () => distance(await middle(), to)).toBeLessThan(5);

    // Let go outside the map, they stay put when the pointer comes back.
    await page.mouse.move(to.x, frame.y - 40, { steps: 3 });
    await page.mouse.up();
    await page.mouse.move(from.x, from.y, { steps: 3 });
    expect(distance(await middle(), from)).toBeGreaterThan(60);
  });

  test("a member logs a connection from the map", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signIn(page.request, email);
    await page.goto("/network");
    await (await onMap(page, peerName.slice(0, 20))).press();
    await page.mouse.up();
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

  test("a drag the browser cuts short lets go of the person", async ({ page }) => {
    // A ring of six. Someone connected to over a third of everyone is a hub, which the layout pins.
    const ring = [userId, peerId];
    for (const name of ["Ona", "Ira", "Uma", "Eli"]) ring.push(await addMember(address(name.toLowerCase()), name, unique));
    await sql`delete from public.connections where source_profile_id = ${userId}`;
    for (const [i, source] of ring.entries()) {
      await sql`
        insert into public.connections (source_profile_id, target_profile_id, strength, reason)
        values (${source}, ${ring[(i + 1) % ring.length]!}, 4, 'Practice pod')
      `;
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signIn(page.request, email);
    await page.goto("/network");
    const { map, middle, press, frame } = await onMap(page, "Mo Mapper");

    const corner = { x: frame.x + 40, y: frame.y + 40 };
    await press();
    await page.mouse.move(corner.x, corner.y, { steps: 5 });
    await expect.poll(async () => distance(await middle(), corner)).toBeLessThan(5);
    const held = await middle();
    await map.dispatchEvent("pointercancel");
    // No longer held to the pointer, they drift with their connections.
    await expect.poll(async () => distance(await middle(), held)).toBeGreaterThan(0.1);
  });

  test("hiding a layer with someone from it selected leaves no one selected", async ({ page }) => {
    const [organization] = await sql<{ id: string }[]>`
      insert into public.organizations (name, slug) values (${organizationName}, ${`map-${unique}`}) returning id
    `;
    await sql`insert into public.profile_organizations (profile_id, organization_id) values (${userId}, ${organization!.id})`;
    await sql`
      insert into public.connections (source_profile_id, target_profile_id, strength, reason)
      values (${peerId}, ${userId}, 1, '')
    `;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signIn(page.request, email);
    await page.goto("/network?orgs=1");
    const { map, press } = await onMap(page, organizationName.slice(0, 20));
    await press();
    await page.mouse.up();
    await expect(page.getByLabel("Selected network node details").getByRole("heading", { name: organizationName })).toBeVisible();
    await page.getByLabel("Show Organizations").click();
    await expect(page.getByText("Click any node on the map")).toBeVisible();
    // Lines are faint only beside someone selected or filtered for.
    await expect(map.locator('path[stroke-opacity="0.16"]')).toHaveCount(0);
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

    // A drag the browser cuts short puts it back, and doesn't move it.
    const resting = (await note.boundingBox())!;
    await page.mouse.move(resting.x + resting.width / 2, resting.y + 8);
    await page.mouse.down();
    await page.mouse.move(resting.x + resting.width / 2 - 50, resting.y + 8, { steps: 4 });
    await note.dispatchEvent("pointercancel");
    await expect.poll(() => note.boundingBox()).toEqual(resting);
    await page.mouse.move(resting.x + resting.width / 2 - 90, resting.y + 8, { steps: 4 });
    await page.mouse.up();
    expect(await note.boundingBox()).toEqual(resting);

    // After another desire is posted, this one can be opened again and stays open. What's half-written
    // about one isn't carried over to the next.
    await drawer.getByLabel("Add a comment").fill("Half a thought");
    await page.getByRole("button", { name: "Post a desire" }).click();
    await page.getByLabel("Title").fill(`Another ${unique}`);
    await page.getByRole("button", { name: "Put it on the wall" }).click();
    await expect(drawer.getByRole("heading", { name: `Another ${unique}` })).toBeVisible();
    await expect(drawer.getByLabel("Add a comment")).toHaveValue("");
    await note.press("Enter");
    await expect(drawer.getByRole("heading", { name: `A wish ${unique}` })).toBeVisible();
    await drawer.getByLabel("Add a comment").fill("Still in");
    await drawer.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(drawer.getByText("Comments (2)")).toBeVisible();
  });
});
