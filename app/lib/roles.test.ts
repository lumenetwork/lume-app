import { describe, expect, test } from "vitest";

import { ADMIN_ROLE, checkRoleChange, CIRCLE_LEAD_ROLE, REMOVAL_REASON_MAX } from "./roles";

describe("checkRoleChange", () => {
  test("prevents stripping Admin from another user or the sole active Admin", () => {
    expect(
      checkRoleChange({
        current: [ADMIN_ROLE],
        next: [],
        isSelf: false,
        otherAdmins: 2,
        reason: "Rotating off",
      }),
    ).toEqual({ ok: false, problem: "Admins can't remove Admin status from someone else." });

    expect(
      checkRoleChange({
        current: [ADMIN_ROLE],
        next: [],
        isSelf: true,
        otherAdmins: 0,
        reason: "Stepping down",
      }),
    ).toEqual({
      ok: false,
      problem: "You're the only active Admin, so you can't step down until someone else is one.",
    });
  });

  test("allows stepping down when another Admin exists and reason is provided", () => {
    expect(
      checkRoleChange({
        current: [ADMIN_ROLE, CIRCLE_LEAD_ROLE],
        next: [CIRCLE_LEAD_ROLE],
        isSelf: true,
        otherAdmins: 1,
        reason: "Term ended",
      }),
    ).toEqual({ ok: true });
  });

  test("requires a valid reason for any role removal and blocks granting to deactivated accounts", () => {
    expect(
      checkRoleChange({
        current: [CIRCLE_LEAD_ROLE],
        next: [],
        isSelf: false,
        otherAdmins: 1,
        reason: "   ",
      }),
    ).toEqual({ ok: false, problem: "Say why you're removing this role." });

    expect(
      checkRoleChange({
        current: [CIRCLE_LEAD_ROLE],
        next: [],
        isSelf: false,
        otherAdmins: 1,
        reason: "x".repeat(REMOVAL_REASON_MAX + 1),
      }).ok,
    ).toBe(false);

    expect(
      checkRoleChange({
        current: [],
        next: [CIRCLE_LEAD_ROLE],
        isSelf: false,
        otherAdmins: 1,
        targetDeactivated: true,
      }),
    ).toEqual({
      ok: false,
      problem: "This account is deactivated. Reactivate it before granting a role.",
    });
  });
});
