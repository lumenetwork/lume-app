import { execSync } from "node:child_process";

import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

import { LOCAL_DATABASE_URL } from "../supabase/local";

/**
 * Sign-in and claim attempts land in `auth_events`. A requested sign-in email goes to local
 * Supabase's Mailpit; the sign-in itself uses a token the admin API makes, so the test needn't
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

test.describe("auth_events records sign-in and claim attempts in workerd", () => {
  const sql = postgres(LOCAL_DATABASE_URL, { max: 1, onnotice: () => {} });
  const admin = localSupabase();
  const email = `e2e-auth-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.org`;
  let userId = "";
  let startedAt = new Date();

  test.beforeAll(async () => {
    const [{ now }] = await sql<{ now: Date }[]>`select now()`;
    startedAt = now;
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
  });

  test.afterAll(async () => {
    await sql`delete from public.auth_events where email = ${email} or user_id = ${userId}`;
    await sql`delete from public.auth_events where kind = 'sign_in' and email is null and created_at >= ${startedAt}`;
    await sql`delete from public.user_archive where email = ${email}`;
    await admin.auth.admin.deleteUser(userId);
    await sql.end();
  });

  const eventsFor = (where: { email?: string; userId?: string }) => sql<
    { kind: string; method: string | null; outcome: string; detail: string | null }[]
  >`
    select kind, method, outcome, detail from public.auth_events
    where ${where.email ? sql`email = ${where.email}` : sql`user_id = ${where.userId!}`}
    order by created_at, id
  `;

  test("requesting a sign-in email is recorded", async ({ request }) => {
    const res = await request.post("/sign-in", {
      // Turnstile's test secret accepts any token.
      form: { intent: "email", email, "cf-turnstile-response": "test-turnstile-token" },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(200);
    expect(await eventsFor({ email })).toEqual([
      { kind: "link_requested", method: null, outcome: "succeeded", detail: null },
    ]);
  });

  test("a wrong 6-digit code is recorded as a failed sign-in", async ({ request }) => {
    const res = await request.post("/sign-in", {
      form: { intent: "verify_otp", email, token: "000000" },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(400);
    const signIns = (await eventsFor({ email })).filter((e) => e.kind === "sign_in");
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

  test("a good email link signs in, then claims fail without an archive record and succeed with one", async ({
    request,
  }) => {
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (error) throw error;
    const signIn = await request.post("/auth/callback", {
      form: { token_hash: data.properties.hashed_token, type: "email" },
      maxRedirects: 0,
    });
    expect(signIn.status()).toBe(303);

    const claimForm = {
      firstName: "E2E",
      lastName: "Claimer",
      location: "Seattle",
      countryCode: "US",
      shortBio: "",
      introduction: "Hello from the end-to-end test.",
      agreed: "on",
    };
    // The action refuses the claim; the page's loader then sends a visitor without an archive
    // record on to their next step.
    const failedClaim = await request.post("/claim", { form: claimForm, maxRedirects: 0 });
    expect(failedClaim.status()).toBe(302);
    expect(failedClaim.headers()["location"]).toBe("/pending");

    await sql`
      insert into public.user_archive (legacy_id, email, display_name)
      values (${`e2e-${email}`}, ${email}, 'E2E Claimer')
    `;
    const claimed = await request.post("/claim", { form: claimForm, maxRedirects: 0 });
    expect(claimed.status()).toBe(302);
    expect(claimed.headers()["location"]).toBe("/dashboard");

    const events = await eventsFor({ userId });
    expect(events).toEqual([
      { kind: "sign_in", method: "email_link", outcome: "succeeded", detail: null },
      { kind: "claim", method: null, outcome: "failed", detail: "No unclaimed archive profile matches this email." },
      { kind: "claim", method: null, outcome: "succeeded", detail: null },
    ]);
  });
});
