import { describe, expect, test } from "vitest";

import type { RequestServices } from "~/context";
import type { AuthEvent } from "./auth-events.server";
import { signInFormAction, signInFormSettings } from "./sign-in.server";
import type { TurnstileCheckResult } from "./turnstile.server";

type AuthCall = [name: string, args: unknown];

/** Services with a stand-in Supabase whose calls return `replies` by name, or an empty success. */
function fakeServices(replies: Record<string, unknown> = {}, turnstile: TurnstileCheckResult = { ok: true }) {
  const calls: AuthCall[] = [];
  const events: AuthEvent[] = [];
  const auth = new Proxy(
    {},
    {
      get: (_, name: string) => async (args: unknown) => {
        calls.push([name, args]);
        return replies[name] ?? { data: {}, error: null };
      },
    },
  );
  const services = {
    supabase: { auth },
    verifyTurnstile: async () => turnstile,
    recordAuthEvent: async (event: AuthEvent) => void events.push(event),
    settings: { googleSignInEnabled: true, turnstileSiteKey: "key" },
  } as unknown as RequestServices;
  return { services, calls, events };
}

function post(fields: Record<string, string>, cookie = "") {
  return new Request("https://lumenetwork.org/sign-in", {
    method: "POST",
    headers: cookie ? { Cookie: cookie } : {},
    body: new URLSearchParams(fields),
  });
}

/** What the action returned: `data()`'s body and status. */
async function submit(request: Request, services: RequestServices) {
  const result = (await signInFormAction(request, services)) as { data: unknown; init: ResponseInit | null };
  return { ...(result.data as object), status: result.init?.status ?? 200 };
}

describe("the sign-in form", () => {
  test("sends a link that lands on the callback, carrying a pending invite", async () => {
    const { services, calls, events } = fakeServices();
    const result = await submit(post({ intent: "email", email: " Ada@Example.org " }, "lume_invite=ABCDEFGHJK"), services);

    expect(result).toMatchObject({ error: null, sentTo: "ada@example.org", status: 200, sendId: expect.any(String) });
    expect(calls).toEqual([
      [
        "signInWithOtp",
        {
          email: "ada@example.org",
          options: { emailRedirectTo: "https://lumenetwork.org/auth/callback?type=email&invite=ABCDEFGHJK" },
        },
      ],
    ]);
    expect(events).toEqual([{ kind: "link_requested", outcome: "succeeded", email: "ada@example.org", detail: null }]);
  });

  test("says so when the email can't be sent, and records why", async () => {
    const { services, events } = fakeServices({ signInWithOtp: { error: { code: "over_email_send_rate_limit" } } });
    expect(await submit(post({ email: "ada@example.org" }), services)).toMatchObject({ status: 502, sentTo: null });
    expect(events).toMatchObject([{ outcome: "failed", detail: "over_email_send_rate_limit" }]);
  });

  test("needs a passed Turnstile check to send an email, but not to check a code", async () => {
    const refused = { ok: false, status: 400, error: "Please complete the verification." } as const;
    const { services, calls } = fakeServices({ verifyOtp: { data: {}, error: { code: "otp_expired" } } }, refused);

    expect(await submit(post({ email: "ada@example.org" }), services)).toEqual({ error: refused.error, sentTo: null, status: 400 });
    expect(calls).toEqual([]);
    await submit(post({ intent: "verify_otp", email: "ada@example.org", token: "123456" }), services);
    expect(calls.map(([name]) => name)).toEqual(["verifyOtp"]);
  });

  test("refuses an intent it doesn't know, rather than sending an email unchecked", async () => {
    const { services, calls } = fakeServices({}, { ok: false, status: 400, error: "Please complete the verification." });
    expect(await submit(post({ intent: "anything", email: "ada@example.org" }), services)).toMatchObject({ status: 400 });
    expect(calls).toEqual([]);
  });

  test("a wrong or malformed code keeps the code step, and is recorded", async () => {
    const { services, events } = fakeServices({ verifyOtp: { data: {}, error: { code: "otp_expired" } } });
    for (const token of ["123456", "12"]) {
      const result = await submit(post({ intent: "verify_otp", email: "ada@example.org", token }), services);
      expect(result).toMatchObject({ status: 400, sentTo: "ada@example.org" });
    }
    expect(events.map((e) => e.detail)).toEqual(["otp_expired", "malformed_code"]);
  });

  test("Google sign-in goes to Google and back to the callback", async () => {
    const { services, calls } = fakeServices({ signInWithOAuth: { data: { url: "https://accounts.google.com/x" }, error: null } });
    const redirected = await signInFormAction(post({ intent: "google" }), services).catch((r: unknown) => r);
    expect((redirected as Response).headers.get("Location")).toBe("https://accounts.google.com/x");
    expect(calls[0]).toEqual([
      "signInWithOAuth",
      { provider: "google", options: { redirectTo: "https://lumenetwork.org/auth/callback" } },
    ]);
  });

  test("refuses an address that isn't one, and says when sign-in isn't set up", async () => {
    const { services } = fakeServices();
    expect(await submit(post({ email: "nope" }), services)).toMatchObject({ status: 400 });
    expect(await submit(post({ email: "ada@example.org" }), { ...services, supabase: null })).toMatchObject({ status: 503 });
  });

  test("explains an expired link", () => {
    const { services } = fakeServices();
    const settings = (url: string) => signInFormSettings(new Request(url), services);
    expect(settings("https://lumenetwork.org/sign-in?error=link").linkError).toContain("expired");
    expect(settings("https://lumenetwork.org/sign-in")).toEqual({
      googleEnabled: true,
      turnstileSiteKey: "key",
      linkError: null,
    });
  });
});
