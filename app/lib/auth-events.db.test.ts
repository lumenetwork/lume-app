import { describe, expect, test, vi } from "vitest";

import { authErrorDetail, authEventRecorder } from "./auth-events.server";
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
});
