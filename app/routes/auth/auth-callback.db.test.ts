import { expect, test, vi } from "vitest";

import type { AuthEvent } from "~/lib/auth-events.server";
import type { Db } from "~/lib/db.server";
import { createInvite } from "~/lib/invites.server";
import type { SupabaseClient } from "~/lib/supabase.server";
import { addAuthUser, addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { createTestContext, outcomeOf, postTo } from "~/lib/test-services";
import { action, loader } from "./auth-callback";

const token = "abcdefgh12345678";
const email = "callback@example.org";
const expired = { data: { user: null }, error: { code: "otp_expired" } };

/** The page with a stand-in Supabase that gives `answer` to whatever it's asked. */
function callbackPage(sql: Db, answer: unknown) {
  const events: AuthEvent[] = [];
  const verifyOtp = vi.fn(async () => answer);
  const auth = { verifyOtp, exchangeCodeForSession: async () => answer };
  const { context } = createTestContext({
    sql,
    services: { supabase: { auth } as unknown as SupabaseClient, recordAuthEvent: async (e) => void events.push(e) },
  });
  return {
    events,
    verifyOtp,
    open: (query: string, cookie = "") => {
      const request = new Request(`https://lumenetwork.org/auth/callback${query}`, { headers: { Cookie: cookie } });
      return outcomeOf(() => loader({ context, request } as never));
    },
    post: (fields: Record<string, string>) => postTo(action, { token_hash: token, type: "email", ...fields }, { context }),
  };
}

const locationOf = (outcome: unknown) => (outcome as Response).headers.get("Location");

describeDb("/auth/callback, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("opening an email link only shows the page that posts its token, so scanners can't use it up", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { open, verifyOtp } = callbackPage(sql, expired);
      expect(await open(`?token_hash=${token}&type=email&invite=ABCDEFGHJK`)).toEqual({
        tokenHash: token,
        type: "email",
        invite: "ABCDEFGHJK",
      });
      expect(verifyOtp).not.toHaveBeenCalled();
      expect(locationOf(await open(""))).toBe("/sign-in?error=link");
    });
  });

  test("a refused link or Google code is recorded and goes back to sign in", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { open, post, events } = callbackPage(sql, expired);
      expect(await post({})).toMatchObject({ status: 303, location: "/sign-in?error=link" });
      expect(locationOf(await open("?code=abc"))).toBe("/sign-in?error=link");
      expect(events).toMatchObject([
        { kind: "sign_in", method: "email_link", outcome: "failed", detail: "otp_expired" },
        { kind: "sign_in", method: "pkce", outcome: "failed", detail: "otp_expired" },
      ]);
    });
  });

  test("an email link signs its owner in, accepting the invite it carries", async () => {
    await inRolledBackTransaction(async (sql) => {
      const createdBy = await addMember(sql, "inviter@example.org");
      const created = await createInvite(sql, { createdBy, note: "Come along", inviterStrength: null });
      const id = await addAuthUser(sql, email);
      const { post, events } = callbackPage(sql, { data: { user: { id, email } }, error: null });
      expect(await post({ invite: created.ok ? created.code : "" })).toMatchObject({ status: 303, location: "/welcome" });
      expect(events).toEqual([{ kind: "sign_in", method: "email_link", outcome: "succeeded", email, userId: id }]);
    });
  });

  test("a sign-in from Google is recorded as Google's, and an older email link's as a link", async () => {
    await inRolledBackTransaction(async (sql) => {
      const id = await addMember(sql, email);
      for (const provider of ["google", "email"]) {
        const user = { id, email, app_metadata: { provider } };
        const { open, events } = callbackPage(sql, { data: { user }, error: null });
        expect(locationOf(await open("?code=abc"))).toBe("/welcome/profile");
        expect(events).toMatchObject([{ method: provider === "google" ? "google" : "email_link", outcome: "succeeded" }]);
      }
    });
  });

  test("a newcomer who signs in with Google accepts the invite they opened", async () => {
    await inRolledBackTransaction(async (sql) => {
      const created = await createInvite(sql, { createdBy: await addMember(sql, "inviter@example.org"), note: "Come along", inviterStrength: null });
      const user = { id: await addAuthUser(sql, email), email, app_metadata: { provider: "google" } };
      const { open } = callbackPage(sql, { data: { user }, error: null });
      expect(locationOf(await open("?code=abc", `lume_invite=${created.ok && created.code}`))).toBe("/welcome");
    });
  });
});
