import { execSync } from "node:child_process";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

import { LOCAL_DATABASE_URL } from "../supabase/local";

/**
 * Sign-in, claiming, and the /claim link, recorded in `auth_events`. A requested sign-in email
 * goes to local Supabase's Mailpit; sign-ins use tokens the admin API makes, so the test needn't
 * read the email.
 */
function localSupabase() {
  // A fixed command, run through the shell so Windows finds npx.cmd.
  const status = JSON.parse(
    execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }),
  ) as { API_URL: string; SECRET_KEY: string };
  const host = new URL(status.API_URL).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing: Supabase at ${host}, not this computer.`);
  return createClient(status.API_URL, status.SECRET_KEY, { auth: { persistSession: false } });
}

test.describe.configure({ mode: "serial" });

test.describe("sign-in, claiming and the /claim link in workerd", () => {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  const admin = localSupabase();
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // An archived member, and someone Lume has never seen.
  const email = `e2e-auth-${unique}@example.org`;
  const strangerEmail = `e2e-stranger-${unique}@example.org`;
  const userIds: string[] = [];
  let startedAt = new Date();

  test.beforeAll(async () => {
    const [{ now }] = await sql<{ now: Date }[]>`select now()`;
    startedAt = now;
    for (const address of [email, strangerEmail]) {
      const { data, error } = await admin.auth.admin.createUser({ email: address, email_confirm: true });
      if (error) throw error;
      userIds.push(data.user.id);
    }
    await sql`
      insert into public.user_archive (legacy_id, email, first_name, last_name, display_name, location, country_code)
      values (${`e2e-${unique}`}, ${email}, 'E2E', 'Returner', 'E2E Returner', 'Seattle', 'US')
    `;
  });

  test.afterAll(async () => {
    await sql`delete from public.auth_events where email in (${email}, ${strangerEmail}) or user_id in ${sql(userIds)}`;
    await sql`delete from public.auth_events where email is null and created_at >= ${startedAt}`;
    await sql`delete from public.user_archive where email = ${email}`;
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
    await sql.end();
  });

  const eventsFor = (address: string) => sql<
    { kind: string; method: string | null; outcome: string; detail: string | null }[]
  >`
    select kind, method, outcome, detail from public.auth_events where email = ${address} order by created_at, id
  `;

  async function signInWithLink(request: import("@playwright/test").APIRequestContext, address: string) {
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: address });
    if (error) throw error;
    return request.post("/auth/callback", {
      form: { token_hash: data.properties.hashed_token, type: "email" },
      maxRedirects: 0,
    });
  }

  test("a /claim link counts the click and opens sign-in with the email filled in", async ({ page }) => {
    await page.goto(`/claim?email=${encodeURIComponent(email)}`);
    await expect(page).toHaveURL(`/sign-in?email=${encodeURIComponent(email)}`);
    await expect(page.getByRole("heading", { name: "Lume member sign in" })).toBeVisible();
    await expect(page.getByLabel("Email address")).toHaveValue(email);
    expect(await eventsFor(email)).toEqual([{ kind: "claim_link", method: null, outcome: "succeeded", detail: null }]);
  });

  test("requesting a sign-in email is recorded", async ({ request }) => {
    const res = await request.post("/sign-in", {
      // Turnstile's test secret accepts any token.
      form: { intent: "email", email, "cf-turnstile-response": "test-turnstile-token" },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(200);
    expect((await eventsFor(email)).filter((e) => e.kind === "link_requested")).toEqual([
      { kind: "link_requested", method: null, outcome: "succeeded", detail: null },
    ]);
  });

  test("a wrong 6-digit code is recorded as a failed sign-in", async ({ request }) => {
    const res = await request.post("/sign-in", {
      form: { intent: "verify_otp", email, token: "000000" },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(400);
    const signIns = (await eventsFor(email)).filter((e) => e.kind === "sign_in");
    expect(signIns).toEqual([expect.objectContaining({ method: "email_code", outcome: "failed" })]);
  });

  test("a bad email link is recorded as a failed sign-in, without an email", async ({ request }) => {
    const res = await request.post("/auth/callback", {
      form: { token_hash: "notarealtokenhash000", type: "email" },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toBe("/sign-in?error=link");
    const [row] = await sql<{ outcome: string; detail: string | null }[]>`
      select outcome, detail from public.auth_events
      where kind = 'sign_in' and method = 'email_link' and email is null and created_at >= ${startedAt}
    `;
    expect(row).toMatchObject({ outcome: "failed" });
    expect(row!.detail).toBeTruthy();
  });

  test("an archived member's sign-in claims their record and opens the welcome steps", async ({ request }) => {
    const res = await signInWithLink(request, email);
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toBe("/welcome/agreements");

    const events = (await eventsFor(email)).filter((e) => e.outcome === "succeeded" && e.kind !== "claim_link");
    expect(events.map((e) => e.kind)).toEqual(["link_requested", "sign_in", "claim"]);

    const welcome = await request.get("/welcome/profile");
    expect(await welcome.text()).toContain("Welcome back to Lume");
  });

  test("a sign-in Lume doesn't recognize offers another email or an application", async ({ page, request }) => {
    const res = await signInWithLink(request, strangerEmail);
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toBe("/unrecognized-email");

    // The page itself, with the signed-in session the request context now holds.
    await page.context().addCookies(await request.storageState().then((s) => s.cookies));
    await page.goto("/unrecognized-email");
    await expect(page.getByRole("heading", { name: "We don’t recognize that email" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Try another email" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Apply to join" })).toHaveAttribute(
      "href",
      `/sign-up?email=${encodeURIComponent(strangerEmail)}`,
    );
  });
});
