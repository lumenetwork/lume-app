import { describe, expect, test, vi } from "vitest";

import { authErrorDetail, authEventRecorder, listAuthEvents } from "./auth-events.server";
import { connectTestDb, testDbReachable } from "./test-db";

describe("authErrorDetail", () => {
  test("prefers Supabase's error code, then its status", () => {
    expect(authErrorDetail({ code: "otp_expired", status: 403 })).toBe("otp_expired");
    expect(authErrorDetail({ status: 429 })).toBe("status_429");
    expect(authErrorDetail({})).toBe("unknown");
    expect(authErrorDetail(null)).toBeNull();
  });
});

const describeDb = (await testDbReachable()) ? describe : describe.skip;

describeDb("recording auth events against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("records an attempt with a lowercased email", async () => {
    await inRolledBackTransaction(async (tx) => {
      const record = authEventRecorder(() => tx);
      await record({ kind: "link_requested", outcome: "succeeded", email: "Mixed@Example.org" });
      const rows = await tx`
        select kind, method, outcome, email, detail from public.auth_events where email = 'mixed@example.org'
      `;
      expect(rows).toEqual([
        { kind: "link_requested", method: null, outcome: "succeeded", email: "mixed@example.org", detail: null },
      ]);
    });
  });

  test("a failed insert neither throws nor breaks the request's transaction", async () => {
    await inRolledBackTransaction(async (tx) => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      // A method on a non-sign-in event breaks a check constraint.
      await authEventRecorder(() => tx)({ kind: "claim", method: "google", outcome: "failed" });
      expect(error).toHaveBeenCalledOnce();
      error.mockRestore();

      const [row] = await tx<{ ok: number }[]>`select 1 as ok`;
      expect(row).toEqual({ ok: 1 });
    });
  });

  test("lists events newest first, a page at a time, naming the member", async () => {
    await inRolledBackTransaction(async (tx) => {
      const email = "listed-member@example.org";
      const [user] = await tx<{ id: string }[]>`
        insert into auth.users (id, email, aud, role)
        values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated')
        returning id
      `;
      await tx`
        insert into public.profiles (id, email, display_name, status)
        values (${user!.id}, ${email}, 'Lee Listed', 'active')
      `;
      // Dated ahead of anything else in the table, so they're its newest three.
      await tx`
        insert into public.auth_events (kind, method, outcome, email, user_id, detail, created_at)
        values
          ('link_requested', null, 'succeeded', ${email}, null, null, now() + interval '3 hours'),
          ('sign_in', 'email_code', 'succeeded', ${email}, ${user!.id}, null, now() + interval '2 hours'),
          ('sign_in', 'email_link', 'failed', null, null, 'otp_expired', now() + interval '1 hour')
      `;

      const first = await listAuthEvents(tx, 1, {}, 2);
      expect(first.total).toBeGreaterThanOrEqual(3);
      expect(first.events.map((e) => [e.kind, e.method, e.outcome])).toEqual([
        ["link_requested", null, "succeeded"],
        ["sign_in", "email_code", "succeeded"],
      ]);
      expect(first.events[0]!.member).toBeNull();
      expect(first.events[1]!.member).toEqual({ id: user!.id, displayName: "Lee Listed", active: true });

      const second = await listAuthEvents(tx, 2, {}, 2);
      expect(second.events[0]).toMatchObject({ kind: "sign_in", outcome: "failed", email: null, detail: "otp_expired" });
    });
  });

  test("filters by part of an email, in any case, and by failures", async () => {
    await inRolledBackTransaction(async (tx) => {
      await tx`
        insert into public.auth_events (kind, method, outcome, email, detail)
        values
          ('link_requested', null, 'succeeded', 'pat_filtered@example.org', null),
          ('sign_in', 'email_code', 'failed', 'pat_filtered@example.org', 'otp_expired'),
          ('sign_in', 'email_code', 'failed', 'patxfiltered@example.org', 'otp_expired'),
          ('link_requested', null, 'failed', 'pat%filtered@example.org', 'over_email_send_rate_limit')
      `;

      const byEmail = await listAuthEvents(tx, 1, { email: " PAT_Filtered@ " });
      expect(byEmail.total).toBe(2);
      expect(byEmail.events.every((e) => e.email === "pat_filtered@example.org")).toBe(true);

      const failed = await listAuthEvents(tx, 1, { email: "filtered@example.org", failedOnly: true });
      expect(failed.events.map((e) => e.email).sort()).toEqual([
        "pat%filtered@example.org",
        "pat_filtered@example.org",
        "patxfiltered@example.org",
      ]);

      // `%` matches itself, not anything.
      expect((await listAuthEvents(tx, 1, { email: "pat%f" })).events.map((e) => e.email)).toEqual([
        "pat%filtered@example.org",
      ]);
    });
  });
});
