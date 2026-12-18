import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { LOCAL_DATABASE_URL } from "../supabase/local";
import { localSupabase } from "./local-supabase";

/** The sign-in form's code step, as the browser shows it. Sign-in email goes to local Mailpit. */
test.describe("the sign-in code step in workerd", () => {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  const admin = localSupabase();
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e-code-step-${unique}@example.org`;
  // A member from before the relaunch who fills in the Join page.
  const returningEmail = `e2e-code-step-returning-${unique}@example.org`;
  const userIds: string[] = [];

  test.beforeAll(async () => {
    for (const address of [email, returningEmail]) {
      const { data, error } = await admin.auth.admin.createUser({ email: address, email_confirm: true });
      if (error) throw error;
      userIds.push(data.user.id);
    }
    await sql`
      insert into public.user_archive (legacy_id, email, first_name, last_name, display_name, location, country_code)
      values (${`e2e-${unique}`}, ${returningEmail}, 'E2E', 'Returner', 'E2E Returner', 'Seattle', 'US')
    `;
  });

  test.afterAll(async () => {
    await sql`delete from public.auth_events where email in (${email}, ${returningEmail}) or user_id in ${sql(userIds)}`;
    await sql`delete from public.application_drafts where email = ${returningEmail}`;
    await sql`delete from public.user_archive where email = ${returningEmail}`;
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
    await sql.end();
  });

  test("replaces the email form, resends after the wait, and goes back for a different email", async ({ page }) => {
    await page.clock.install();
    await page.goto("/sign-in");
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Send sign-in link" }).click();

    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    await expect(page.getByText("It could take a minute or two to arrive.")).toBeVisible();
    await expect(page.getByLabel("Email address")).toHaveCount(0);
    const resend = page.getByRole("button", { name: /^Resend email/ });
    const newestCode = page.getByText("If you resend, use the code from the newest email.");
    await expect(resend).toBeDisabled();
    await expect(resend).toHaveText("Resend email in 90 s");
    await expect(newestCode).toHaveCount(0);

    await page.clock.fastForward("01:29");
    await expect(resend).toBeDisabled();
    await page.clock.fastForward("00:02");
    await expect(resend).toHaveText("Resend email");
    await expect(newestCode).toBeVisible();
    // The browser's clock skipped the wait, but local Supabase's own, `max_frequency = "1s"` in
    // supabase/config.toml, runs in real time.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await resend.click();
    await expect(resend).toHaveText(/Resend email in \d+ s/);
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    const requested = await sql`
      select 1 from public.auth_events where email = ${email} and kind = 'link_requested' and outcome = 'succeeded'
    `;
    expect(requested).toHaveLength(2);

    // A wrong code keeps the code step up, with its error.
    await page.getByLabel("6-digit code").fill("000000");
    await page.getByRole("button", { name: "Verify code" }).click();
    await expect(page.getByRole("alert")).toContainText("resend the email below");
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

    await page.getByRole("button", { name: "Use a different email" }).click();
    await expect(page.getByLabel("Email address")).toHaveValue(email);
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toHaveCount(0);
  });

  test("on the Join page, a returning member keeps what they wrote and can resend the email", async ({ page }) => {
    await page.clock.install();
    await page.goto("/sign-up");
    await page.getByLabel(/First Name/).fill("E2E");
    await page.getByLabel(/Last Name/).fill("Returner");
    await page.getByLabel(/^Email/).fill(returningEmail);
    await page.getByLabel(/City or Region/).fill("Seattle");
    await page.getByLabel(/^Introduction/).fill("Thumb-typed before Lume recognized me.");
    await page.getByRole("button", { name: "Submit application" }).click();

    const heading = page.getByRole("heading", { name: "We recognize your email" });
    await expect(heading).toBeVisible();
    await expect(page.getByText("It could take a minute or two to arrive.")).toBeVisible();
    const [draft] = await sql`select introduction from public.application_drafts where email = ${returningEmail}`;
    expect(draft).toEqual({ introduction: "Thumb-typed before Lume recognized me." });

    const resend = page.getByRole("button", { name: /^Resend email/ });
    await expect(resend).toBeDisabled();
    await page.clock.fastForward("01:31");
    // Local Supabase's own wait between emails runs in real time (`max_frequency` in config.toml).
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await resend.click();
    await expect(resend).toHaveText(/Resend email in \d+ s/);
    await expect(heading).toBeVisible();
    const requested = await sql`
      select 1 from public.auth_events
      where email = ${returningEmail} and kind = 'link_requested' and outcome = 'succeeded'
    `;
    expect(requested).toHaveLength(2);
  });
});
