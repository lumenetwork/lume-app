import { describe, expect, test, vi } from "vitest";

import type { AuthEvent } from "~/lib/auth-events.server";
import type { SupabaseClient } from "~/lib/supabase.server";
import { createTestContext, outcomeOf, postTo } from "~/lib/test-services";
import { action, loader } from "./auth-callback";

const expired = { data: { user: null }, error: { code: "otp_expired" } };
const token = "abcdefgh12345678";

function setUp(answer: unknown) {
  const events: AuthEvent[] = [];
  const verifyOtp = vi.fn(async () => answer);
  const auth = { verifyOtp, exchangeCodeForSession: async () => answer };
  const { context } = createTestContext({
    services: { supabase: { auth } as unknown as SupabaseClient, recordAuthEvent: async (e) => void events.push(e) },
  });
  const open = (query: string) =>
    outcomeOf(() => loader({ context, request: new Request(`https://lumenetwork.org/auth/callback${query}`) } as never));
  return { context, events, verifyOtp, open };
}

describe("/auth/callback", () => {
  test("opening an email link only shows the page that posts its token, so scanners can't use it up", async () => {
    const { verifyOtp, open } = setUp(expired);
    expect(await open(`?token_hash=${token}&type=email&invite=ABCDEFGHJK`)).toEqual({
      tokenHash: token,
      type: "email",
      invite: "ABCDEFGHJK",
    });
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(((await open("")) as Response).headers.get("Location")).toBe("/sign-in?error=link");
  });

  test("a refused link or Google code is recorded and goes back to sign in", async () => {
    const { context, events, open } = setUp(expired);
    expect(await postTo(action, { token_hash: token, type: "email" }, { context })).toMatchObject({
      status: 303,
      location: "/sign-in?error=link",
    });
    expect(((await open("?code=abc")) as Response).headers.get("Location")).toBe("/sign-in?error=link");
    expect(events).toMatchObject([
      { kind: "sign_in", method: "email_link", outcome: "failed", detail: "otp_expired" },
      { kind: "sign_in", method: "pkce", outcome: "failed", detail: "otp_expired" },
    ]);
  });

  test("a sign-in from Google is recorded as Google's", async () => {
    const user = { id: "1", email: "nobody", app_metadata: { provider: "google" } };
    const { events, open } = setUp({ data: { user }, error: null });
    // The made-up address stops it there, before the database is needed.
    await open("?code=abc");
    expect(events).toMatchObject([{ method: "google", outcome: "succeeded", userId: "1" }]);
  });
});
