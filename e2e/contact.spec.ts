import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { LOCAL_DATABASE_URL } from "../supabase/local";

// The e2e build has no Postmark token, so no email leaves: the send fails, and the message must
// still be saved, marked not emailed, with the visitor told it was received.
test.describe("public Contact form in workerd", () => {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  const email = `e2e-contact-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.org`;

  test.afterAll(async () => {
    await sql`delete from public.contact_submissions where email = ${email}`;
    await sql.end();
  });

  test("marks required fields, and saves a message even when the email can't send", async ({ page }) => {
    await page.goto("/contact");
    await expect(page.locator("html[data-hydrated]")).toBeAttached();

    await expect(page.getByPlaceholder("First Name *")).toBeVisible();
    await expect(page.getByPlaceholder("Last Name *")).toBeVisible();
    await expect(page.getByPlaceholder("Email *")).toBeVisible();
    await expect(page.getByPlaceholder("Phone", { exact: true })).toBeVisible();
    await expect(page.getByPlaceholder("Message *")).toBeVisible();

    await page.getByPlaceholder("First Name *").fill("E2E");
    await page.getByPlaceholder("Last Name *").fill("Tester");
    await page.getByPlaceholder("Email *").fill(email);
    await page.getByPlaceholder("Message *").fill("A message from the end-to-end test.");
    await page.getByRole("button", { name: "Submit" }).click();

    await expect(page.getByRole("heading", { name: "Message sent" })).toBeVisible();

    const rows = await sql<{ message: string; delivered: boolean }[]>`
      select message, delivered_at is not null as delivered
      from public.contact_submissions where email = ${email}
    `;
    expect(rows).toEqual([{ message: "A message from the end-to-end test.", delivered: false }]);
  });
});
