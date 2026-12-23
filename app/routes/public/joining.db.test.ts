import { expect, test, vi } from "vitest";

import type { AuthEvent } from "~/lib/auth-events.server";
import { createInvite } from "~/lib/invites.server";
import { getSignUpDraft } from "~/lib/sign-up-drafts.server";
import type { SupabaseClient } from "~/lib/supabase.server";
import { addAuthUser, addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { createTestContext, outcomeOf, postTo } from "~/lib/test-services";
import { VISITOR_ACCESS } from "~/lib/viewer-access.server";
import { action as join, loader as joinLoader } from "./join";
import { action as signUp } from "./sign-up";

const application = {
  intent: "apply",
  firstName: "Dana",
  lastName: "Draft",
  email: "Dana@Example.org",
  location: "Oslo",
  countryCode: "no",
  introduction: "Practising developmental coaching.",
};
const email = "dana@example.org";

/** A stand-in Supabase that sends no email and accepts any code for `userId`. */
function fakeSupabase(userId?: string) {
  const signInWithOtp = vi.fn(async () => ({ error: null }));
  const verifyOtp = async () => ({ data: { user: { id: userId, email } }, error: null });
  return { signInWithOtp, services: { supabase: { auth: { signInWithOtp, verifyOtp } } as unknown as SupabaseClient } };
}

describeDb("applying on /sign-up, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("saves the application until its email is confirmed, then sends it to the Admins", async () => {
    await inRolledBackTransaction(async (sql) => {
      const userId = await addAuthUser(sql, email);
      const { signInWithOtp, services } = fakeSupabase(userId);
      const { context, sent } = createTestContext({ sql, services });

      expect(await postTo(signUp, application, { context })).toMatchObject({
        status: 200,
        data: { sentTo: email, recognizedArchiveEmail: null },
      });
      expect(signInWithOtp).toHaveBeenCalledOnce();
      expect(await getSignUpDraft(sql, email)).toMatchObject({ firstName: "Dana", countryCode: "NO" });
      expect(sent).toEqual([]);

      const confirmed = await postTo(signUp, { intent: "verify_otp", email, token: "123456" }, { context });
      expect(confirmed).toMatchObject({ status: 302, location: "/pending" });
      expect(sent).toMatchObject([{ to: "contact@example.org", subject: "New Lume membership application: Dana Draft" }]);
      expect(await getSignUpDraft(sql, email)).toBeNull();
    });
  });

  test("someone already signed in with that email applies straight away", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addAuthUser(sql, email);
      const access = { ...VISITOR_ACCESS, status: "pending" as const };
      const { context, sent } = createTestContext({ viewerId, email, access, sql });
      expect(await postTo(signUp, application, { context })).toMatchObject({ location: "/pending" });
      expect(sent).toHaveLength(1);
    });
  });

  test("a returning member is recognized instead, on applying and on a resend", async () => {
    await inRolledBackTransaction(async (sql) => {
      await sql`insert into public.user_archive (legacy_id, email, display_name) values ('joining-test', ${email}, 'Dana')`;
      const { context } = createTestContext({ sql, services: fakeSupabase().services });
      const recognized = { status: 200, data: { recognizedArchiveEmail: email } };
      expect(await postTo(signUp, application, { context })).toMatchObject(recognized);
      expect(await postTo(signUp, { intent: "resend", email }, { context })).toMatchObject(recognized);
    });
  });

  test("refuses a form with mistakes, or an intent it doesn't know, and saves nothing", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { context } = createTestContext({ sql, services: fakeSupabase().services });
      expect(await postTo(signUp, { ...application, introduction: "Hi" }, { context })).toMatchObject({
        status: 400,
        data: { errors: { introduction: expect.any(String) }, fields: { firstName: "Dana" } },
      });
      expect(await postTo(signUp, { ...application, intent: "enrol" }, { context })).toMatchObject({ status: 400 });
      expect(await getSignUpDraft(sql, email)).toBeNull();
    });
  });
});

describeDb("opening an invite link, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("shows a visitor who invited them, and remembers the invite", async () => {
    await inRolledBackTransaction(async (sql) => {
      const createdBy = await addMember(sql, "inviter@example.org", { displayName: "Ivy" });
      const created = await createInvite(sql, { createdBy, note: "Come along", inviterStrength: null });
      const code = created.ok ? created.code : "";
      const open = async (query: string) => {
        const request = new Request(`https://lumenetwork.org/join${query}`);
        const { context } = createTestContext({ sql });
        return (await joinLoader({ request, context } as never)) as { data: { invite: unknown; hadInvalidCode: boolean }; init: ResponseInit };
      };

      const valid = await open(`?invite=${code}`);
      expect(valid.data).toMatchObject({ invite: { inviterName: "Ivy", note: "Come along" }, hadInvalidCode: false });
      expect(new Headers(valid.init.headers).get("Set-Cookie")).toContain(`lume_invite=${code}`);
      expect((await open("?invite=NOTACODE")).data).toMatchObject({ invite: null, hadInvalidCode: true });
      expect((await open("")).data).toMatchObject({ invite: null, hadInvalidCode: false });
    });
  });

  test("doesn't call an invite dead when the database can't be reached", async () => {
    const db = () => {
      throw new Error("connection refused");
    };
    const { context } = createTestContext({ services: { db } });
    const request = new Request("https://lumenetwork.org/join?invite=ABCDEFGH23");
    expect(await outcomeOf(() => joinLoader({ request, context } as never))).toMatchObject({ message: "connection refused" });
  });

  test.each([
    ["the page's address, once the cookie has expired", (code: string) => ({ url: `https://lumenetwork.org/join?invite=${code}` })],
    ["the cookie, on the sign-in page", (code: string) => ({ url: "https://lumenetwork.org/sign-in", cookie: `lume_invite=${code}` })],
  ])("signing in with the emailed code accepts the invite in %s", async (_, arrive) => {
    await inRolledBackTransaction(async (sql) => {
      const createdBy = await addMember(sql, "inviter@example.org");
      const created = await createInvite(sql, { createdBy, note: "Come along", inviterStrength: null });
      const { url, cookie } = arrive(created.ok ? created.code : "") as { url: string; cookie?: string };
      const userId = await addAuthUser(sql, email);
      const { context } = createTestContext({ sql, services: fakeSupabase(userId).services });
      const body = new URLSearchParams({ intent: "verify_otp", email, token: "123456" });
      const request = new Request(url, { method: "POST", body, headers: cookie ? { Cookie: cookie } : {} });
      const redirected = (await outcomeOf(() => join({ request, context } as never))) as Response;
      expect(redirected.headers.get("Location")).toBe("/welcome");
      expect(await sql`select status from public.profiles where id = ${userId}`).toEqual([{ status: "active" }]);
    });
  });

  test("claims a signed-in returning member's record instead, and records it", async () => {
    await inRolledBackTransaction(async (sql) => {
      const createdBy = await addMember(sql, "inviter@example.org");
      const created = await createInvite(sql, { createdBy, note: "Come along", inviterStrength: null });
      const viewerId = await addAuthUser(sql, email);
      await sql`insert into public.user_archive (legacy_id, email, display_name) values ('joining-test', ${email}, 'Dana')`;
      const events: AuthEvent[] = [];
      const { context } = createTestContext({
        viewerId,
        email,
        sql,
        services: { recordAuthEvent: async (event) => void events.push(event) },
      });
      const request = new Request(`https://lumenetwork.org/join?invite=${created.ok && created.code}`);
      const redirected = (await outcomeOf(() => joinLoader({ request, context } as never))) as Response;
      expect(redirected.headers.get("Location")).toBe("/welcome/profile");
      expect(events).toMatchObject([{ kind: "claim", outcome: "succeeded", userId: viewerId }]);
    });
  });

  test("takes someone already signed in straight in, and forgets the invite", async () => {
    await inRolledBackTransaction(async (sql) => {
      const createdBy = await addMember(sql, "inviter@example.org");
      const created = await createInvite(sql, { createdBy, note: "Come along", inviterStrength: null });
      const viewerId = await addAuthUser(sql, email);
      const { context } = createTestContext({ viewerId, email, sql });
      const request = new Request(`https://lumenetwork.org/join?invite=${created.ok && created.code}`);
      const redirected = (await outcomeOf(() => joinLoader({ request, context } as never))) as Response;
      expect(redirected.headers.get("Location")).toBe("/welcome");
      expect(redirected.headers.get("Set-Cookie")).toContain("Max-Age=0");
      expect(await sql`select status from public.profiles where id = ${viewerId}`).toEqual([{ status: "active" }]);
    });
  });
});
