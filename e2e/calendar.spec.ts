import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { LOCAL_DATABASE_URL } from "../supabase/local";
import { localSupabase, signInWithLink } from "./local-supabase";

test.describe("the calendar in workerd", () => {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  const admin = localSupabase();
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e-calendar-${unique}@example.org`;
  const title = `Prefetched salon ${unique}`;
  let userId = "";

  // The browser and the zone cookie agree, so the page doesn't reload itself for a new zone.
  test.use({ timezoneId: "UTC" });

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
    await sql`
      insert into public.profiles (
        id, email, first_name, last_name, display_name, status,
        profile_completed_at, introduction_completed_at, onboarding_completed_at
      )
      values (${userId}, ${email}, 'Cal', 'Endar', 'Cal Endar', 'active', now(), now(), now())
    `;
    await sql`
      insert into public.events (title, starts_at, duration_minutes, time_zone, host_id)
      values (${title}, '2030-06-15T12:00:00Z', 60, 'UTC', ${userId})
    `;
  });

  test.afterAll(async () => {
    await sql`delete from public.events where host_id = ${userId}`;
    await sql`delete from public.auth_events where email = ${email} or user_id = ${userId}`;
    await admin.auth.admin.deleteUser(userId);
    await sql.end();
  });

  test("the Monthly view's next month opens from its prefetch, without asking the server", async ({ page, context }) => {
    await signInWithLink(admin, page.request, email);
    await context.addCookies([{ name: "tz", value: "UTC", url: "http://localhost:4173" }]);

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
});
