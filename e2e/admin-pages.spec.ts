import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { LOCAL_DATABASE_URL } from "../supabase/local";
import { localSupabase, signInWithLink } from "./local-supabase";

/** The admin pages reached from /admin/dashboard, as an Admin and as any other member. */
test.describe("the admin subpages in workerd", () => {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  const admin = localSupabase();
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const adminEmail = `e2e-admin-${unique}@example.org`;
  const memberEmail = `e2e-member-${unique}@example.org`;
  // Made an Admin by the test, so the member above stays a plain member.
  const grantedEmail = `e2e-granted-${unique}@example.org`;
  const userIds: string[] = [];

  test.beforeAll(async () => {
    for (const [address, name] of [
      [adminEmail, "Ada Admin"],
      [memberEmail, "Mo Member"],
      [grantedEmail, "Gus Granted"],
    ] as const) {
      const { data, error } = await admin.auth.admin.createUser({ email: address, email_confirm: true });
      if (error) throw error;
      userIds.push(data.user.id);
      await sql`
        insert into public.profiles (
          id, email, first_name, last_name, display_name, status,
          profile_completed_at, introduction_completed_at, onboarding_completed_at
        )
        values (${data.user.id}, ${address}, ${name.split(" ")[0]!}, ${name.split(" ")[1]!}, ${name}, 'active', now(), now(), now())
      `;
    }
    await sql`insert into public.user_roles (profile_id, role_key) values (${userIds[0]!}, 'admin')`;
  });

  test.afterAll(async () => {
    await sql`delete from public.auth_events where email in (${adminEmail}, ${memberEmail}) or user_id in ${sql(userIds)}`;
    await sql`delete from public.role_audit_log where profile_id in ${sql(userIds)} or actor_id in ${sql(userIds)}`;
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
    await sql.end();
  });

  test("an Admin sees the newest sign-ins first, linked to the member", async ({ page }) => {
    const res = await signInWithLink(admin, page.request, adminEmail);
    expect(res.status()).toBe(303);

    await page.goto("/admin/dashboard");
    await page.getByRole("link", { name: "Sign-in activity" }).click();
    await expect(page).toHaveURL("/admin/sign-ins");
    await expect(page.getByRole("heading", { name: "Sign-in activity" })).toBeVisible();

    // Their own sign-in, just now. Other specs sign in alongside, so it needn't be the newest row;
    // the order is checked in auth-events.db.test.ts.
    const row = page.getByRole("row").filter({ hasText: adminEmail }).filter({ hasText: "Sign-in by email link" });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Succeeded");
    await expect(row.getByRole("link", { name: "Ada Admin" })).toHaveAttribute("href", `/members/${userIds[0]}`);

    // Filtering by their email leaves only their events; they have no failures.
    await page.getByLabel("Email contains").fill(adminEmail.toUpperCase());
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(page).toHaveURL(`/admin/sign-ins?email=${encodeURIComponent(adminEmail.toUpperCase())}`);
    await expect(page.getByText(/^\d+ events? match\.$/)).toBeVisible();
    // Every row but the header is theirs.
    await expect(page.getByRole("row").filter({ hasNotText: adminEmail })).toHaveCount(1);

    await page.getByLabel("Failed only").check();
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(page.getByText("Nothing matches.")).toBeVisible();

    await page.getByRole("link", { name: "Clear" }).click();
    await expect(page).toHaveURL("/admin/sign-ins");
    await expect(page.getByLabel("Email contains")).toHaveValue("");
    await expect(page.getByLabel("Failed only")).not.toBeChecked();
  });

  test("an Admin grants Admin from Manage Admins, and the change is listed", async ({ page }) => {
    await signInWithLink(admin, page.request, adminEmail);
    await page.goto("/admin/dashboard");
    await expect(page.getByRole("heading", { name: "Admins" })).toHaveCount(0);
    await page.getByRole("link", { name: "Manage Admins" }).click();
    await expect(page).toHaveURL("/admin/admins");
    await expect(page.getByText("Ada Admin (you)")).toBeVisible();

    await page.getByLabel("Make an active member an Admin").selectOption({ label: `Gus Granted (${grantedEmail})` });
    await page.getByRole("button", { name: "Make Admin" }).click();
    await expect(page.getByRole("status")).toHaveText("Admin granted.");

    const change = page.getByRole("listitem").filter({ hasText: "Gus Granted was granted" });
    await expect(change).toContainText("by Ada Admin");
    const [role] = await sql`select 1 from public.user_roles where profile_id = ${userIds[2]!} and role_key = 'admin'`;
    expect(role).toBeTruthy();
  });

  test("any other member gets a 404", async ({ page }) => {
    await signInWithLink(admin, page.request, memberEmail);
    const managed = await page.request.get("/admin/admins", { maxRedirects: 0 });
    expect(managed.status()).toBe(404);
    const res = await page.request.get("/admin/sign-ins", { maxRedirects: 0 });
    expect(res.status()).toBe(404);
  });
});
