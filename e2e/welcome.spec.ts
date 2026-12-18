import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { LOCAL_DATABASE_URL } from "../supabase/local";
import { localSupabase, signInWithLink } from "./local-supabase";

/** A returning member's welcome profile step, as the browser shows it. */
test.describe("the welcome profile step in workerd", () => {
  // The browser's own zone, which an empty Time Zone field takes.
  test.use({ timezoneId: "America/Toronto" });

  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  const admin = localSupabase();
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e-welcome-${unique}@example.org`;
  const organization = `E2E Institute ${unique}`;
  const joinPageIntroduction = "Written on the Join page before Lume recognized me.";
  let userId = "";

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
    await sql`
      insert into public.user_archive (legacy_id, email, first_name, last_name, display_name, location, country_code, organization)
      values (${`e2e-${unique}`}, ${email}, 'E2E', 'Welcome', 'E2E Welcome', 'Toronto', 'CA', ${organization})
    `;
    // They filled in the Join page before it recognized their email.
    await sql`
      insert into public.application_drafts (email, first_name, last_name, location, country_code, introduction)
      values (${email}, 'E2E', 'Welcome', 'Toronto', 'CA', ${joinPageIntroduction})
    `;
  });

  test.afterAll(async () => {
    await sql`delete from public.auth_events where email = ${email} or user_id = ${userId}`;
    await sql`delete from public.user_archive where email = ${email}`;
    await sql`delete from public.application_drafts where email = ${email}`;
    await sql`delete from public.organizations where name = ${organization}`;
    await admin.auth.admin.deleteUser(userId);
    await sql.end();
  });

  test("offers the old organization, picks a time zone, takes the short bio with the introduction, and maps the organization", async ({
    page,
  }) => {
    const res = await signInWithLink(admin, page.request, email);
    expect(res.headers()["location"]).toBe("/welcome/profile");
    await page.goto("/welcome/profile");

    await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
    await expect(page.getByText("Adult-Development Survey")).toHaveCount(0);
    await expect(page.getByLabel(/Short Bio/)).toHaveCount(0);
    await expect(page.getByText(organization)).toBeVisible();

    const timeZone = page.getByRole("combobox", { name: "Time Zone" });
    await expect(timeZone).toHaveValue("America/Toronto");

    await timeZone.fill("kolkata");
    await expect(page.getByRole("listbox").getByRole("option").first()).toContainText("Kolkata");
    await timeZone.press("Enter");
    await expect(timeZone).toHaveValue("Asia/Kolkata");
    await expect(page.getByRole("listbox")).toHaveCount(0);

    // A name that isn't a zone keeps the form from submitting.
    await timeZone.fill("Atlantis");
    await page.getByRole("radio", { name: "Add it" }).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL("/welcome/profile");
    expect(await timeZone.evaluate((input) => (input as { validationMessage: string }).validationMessage)).toBe(
      "Choose a time zone from the list.",
    );

    // Typing again clears it, so the browser stops showing the message on each keystroke.
    await timeZone.fill("Lon");
    expect(await timeZone.evaluate((input) => (input as { validationMessage: string }).validationMessage)).toBe("");

    // An unambiguous city resolves to its zone when the field loses focus.
    await timeZone.fill("london");
    await timeZone.blur();
    await expect(timeZone).toHaveValue("Europe/London");

    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL("/welcome/introduction");

    const [profile] = await sql<{ timeZone: string }[]>`
      select time_zone as "timeZone" from public.profiles where id = ${userId}
    `;
    expect(profile).toEqual({ timeZone: "Europe/London" });
    const listed = await sql`
      select o.name from public.profile_organizations po
      join public.organizations o on o.id = po.organization_id
      where po.profile_id = ${userId}
    `;
    expect(listed).toEqual([{ name: organization }]);

    // Step 2 opens with the introduction from the Join page, and takes it with the short bio.
    await expect(page.getByLabel("Introduction")).toHaveValue(joinPageIntroduction);
    await page.getByLabel("Introduction").fill("Exploring how adults keep growing, with good company.");
    await page.getByLabel(/Short Bio/).fill("Developmental coach in Toronto");
    await page.getByRole("button", { name: "Enter Lume Network" }).click();
    await expect(page).toHaveURL("/dashboard");
    const [saved] = await sql<{ shortBio: string; onboarded: boolean }[]>`
      select short_bio as "shortBio", onboarding_completed_at is not null as onboarded
      from public.profiles where id = ${userId}
    `;
    expect(saved).toEqual({ shortBio: "Developmental coach in Toronto", onboarded: true });
    expect(await sql`select 1 from public.application_drafts where email = ${email}`).toHaveLength(0);

    // The organization they added is an affiliation on the map: a role, not a strength, and
    // edited from their profile.
    await page.goto("/network?orgs=1");
    const details = page.getByRole("complementary", { name: "Selected network node details" });
    const affiliation = details.getByRole("listitem").filter({ hasText: organization });
    await expect(affiliation).toContainText("Affiliated organization");
    await expect(affiliation).not.toContainText("Level");
    await expect(affiliation.getByRole("link", { name: "Edit in My profile" })).toHaveAttribute("href", "/settings/profile");
  });
});
