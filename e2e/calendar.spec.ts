import { expect, test } from "@playwright/test";

import { localAccounts } from "./accounts";

test.describe("the calendar in workerd", () => {
  const { sql, unique, address, addMember, signIn, cleanUp } = localAccounts();
  const email = address("calendar");
  const title = `Prefetched salon ${unique}`;
  let userId = "";

  // The browser and the zone cookie agree, so the page doesn't reload itself for a new zone.
  test.use({ timezoneId: "UTC" });

  test.beforeAll(async () => {
    userId = await addMember(email, "Cal", "Endar");
    await sql`
      insert into public.events (title, starts_at, duration_minutes, time_zone, host_id, meeting_url)
      values (${title}, '2030-06-15T12:00:00Z', 60, 'UTC', ${userId}, 'https://zoom.us/j/e2e-secret')
    `;
  });

  test.afterAll(async () => {
    await sql`delete from public.events where host_id = ${userId}`;
    await cleanUp();
  });

  test("the Monthly view's next month opens from its prefetch, without asking the server", async ({ page, context }) => {
    await signIn(page.request, email);
    await context.addCookies([{ name: "tz", value: "UTC", url: "http://localhost:23801" }]);

    const isCalendarData = (url: string) => new URL(url).pathname === "/calendar.data";
    const isPrefetch = (url: string) => new URL(url).searchParams.has("prefetch");
    const nextMonthPrefetched = page.waitForResponse(
      (r) => isCalendarData(r.url()) && isPrefetch(r.url()) && new URL(r.url()).searchParams.get("date") === "2030-06-01",
    );
    await page.goto("/calendar?view=month&date=2030-05-01");
    await expect(page.locator("html[data-hydrated]")).toBeAttached();
    await nextMonthPrefetched;

    // Any page-data request other than a prefetch means the navigation waited on the server.
    const waited: string[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname.endsWith(".data") && !isPrefetch(r.url())) waited.push(r.url());
    });

    await page.getByRole("link", { name: "Next month" }).click();
    await expect(page).toHaveURL("/calendar?view=month&date=2030-06-01");
    await expect(page.getByRole("heading", { name: "June 2030" })).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
    expect(waited).toEqual([]);
  });

  test("an event page's add-to-calendar links carry the event page, never the meeting link", async ({ page }) => {
    await signIn(page.request, email);
    const [event] = await sql<{ id: string }[]>`select id from public.events where host_id = ${userId}`;
    await page.goto(`/events/${event!.id}`);
    await expect(page.locator("html[data-hydrated]")).toBeAttached();

    // The "?" shows and hides its explanation on each click.
    const about = page.getByRole("button", { name: "About adding to your calendar" });
    const explanation = page.getByText("This adds a copy that won't change");
    await expect(explanation).toBeHidden();
    await about.click();
    await expect(explanation).toBeVisible();
    await about.click();
    await expect(explanation).toBeHidden();

    // The dropdown opens on click and closes on Escape.
    const menu = page.getByRole("button", { name: "Add to calendar" });
    await menu.click();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("link", { name: "Google Calendar" })).toBeHidden();
    await menu.click();

    const google = await page.getByRole("link", { name: "Google Calendar" }).getAttribute("href");
    expect(new URL(google!).searchParams.get("dates")).toBe("20300615T120000Z/20300615T130000Z");
    const outlook = await page.getByRole("link", { name: "Outlook.com" }).getAttribute("href");
    for (const href of [google!, outlook!]) {
      expect(href).toContain(encodeURIComponent(`/events/${event!.id}`));
      expect(href).not.toContain("e2e-secret");
    }

    const ics = await page.request.get(`/events/${event!.id}/calendar.ics`);
    expect(ics.status()).toBe(200);
    expect(ics.headers()["content-type"]).toContain("text/calendar");
    const body = await ics.text();
    expect(body).toContain(`UID:event-${event!.id}@lumenetwork.org`);
    expect(body).not.toContain("e2e-secret");
  });

  test("a member who opens someone else's edit page is told why they can't use it", async ({ page }) => {
    const guest = address("calendar-guest");
    await addMember(guest, "Gia", "Guest");
    const [event] = await sql<{ id: string }[]>`select id from public.events where title = ${title}`;
    await signIn(page.request, guest);
    await page.goto(`/events/${event!.id}/edit`);
    await expect(page.getByText("Only the event's hosts or an Admin can edit it.")).toBeVisible();
  });

  test("cancelling an event says it's done", async ({ page }) => {
    const [event] = await sql<{ id: string }[]>`
      insert into public.events (title, starts_at, duration_minutes, time_zone, host_id)
      values (${`Called off ${unique}`}, '2031-06-15T12:00:00Z', 60, 'UTC', ${userId}) returning id
    `;
    await signIn(page.request, email);
    await page.goto(`/events/${event!.id}`);
    await expect(page.locator("html[data-hydrated]")).toBeAttached();
    page.on("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Cancel event" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Event cancelled." })).toBeVisible();
  });

  test("the subscribe panel always shows working feed links, and a reset replaces them", async ({ page, context }) => {
    await signIn(page.request, email);
    await context.addCookies([{ name: "tz", value: "UTC", url: "http://localhost:23801" }]);
    await page.goto("/calendar");
    await expect(page.locator("html[data-hydrated]")).toBeAttached();
    await page.getByText("Subscribe in your calendar app").click();

    const myLink = page.getByRole("textbox", { name: /^My Schedule/ });
    const first = await myLink.inputValue();
    expect(first).toMatch(/\/calendar\/my\/[A-Za-z0-9_-]{20}\.ics$/);
    const feed = await page.request.get(new URL(first).pathname);
    expect(feed.status()).toBe(200);
    expect(feed.headers()["content-type"]).toContain("text/calendar");
    expect(await feed.text()).toContain(title);

    // The same links on every visit.
    await page.reload();
    await page.getByText("Subscribe in your calendar app").click();
    await expect(myLink).toHaveValue(first);

    await page.getByRole("button", { name: "Reset links" }).click();
    await expect(page.getByRole("status").filter({ hasText: "New links made." })).toBeVisible();
    await expect(myLink).not.toHaveValue(first);
    expect((await page.request.get(new URL(first).pathname)).status()).toBe(404);
    expect((await page.request.get(new URL(await myLink.inputValue()).pathname)).status()).toBe(200);
  });
});
