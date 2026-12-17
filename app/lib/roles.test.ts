import { describe, expect, test } from "vitest";

import { ADMIN_ROLE, checkRoleChange, CIRCLE_LEAD_ROLE, parseAdminRoleForm, REMOVAL_REASON_MAX } from "./roles";

describe("parseAdminRoleForm", () => {
  const ID = "5b1f2d3e-8c4a-4f6b-9d2e-1a3b5c7d9e0f";
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return f;
  };

  test("reads grant and remove, with the reason trimmed", () => {
    expect(parseAdminRoleForm(form({ intent: "grant_admin", profileId: ID }))).toEqual({
      ok: true,
      value: { profileId: ID, admin: true, reason: "" },
    });
    expect(parseAdminRoleForm(form({ intent: "remove_admin", profileId: ID, reason: " Term ended " }))).toEqual({
      ok: true,
      value: { profileId: ID, admin: false, reason: "Term ended" },
    });
  });

  test("rejects an unknown action or a missing member", () => {
    expect(parseAdminRoleForm(form({ intent: "delete", profileId: ID }))).toEqual({ ok: false, error: "Unknown action." });
    expect(parseAdminRoleForm(form({ intent: "grant_admin", profileId: "" }))).toEqual({
      ok: false,
      error: "Choose a member.",
    });
  });
});

describe("checkRoleChange", () => {
  test("lets an Admin remove Admin from another Admin, but never from the sole active Admin", () => {
    expect(
      checkRoleChange({
        current: [ADMIN_ROLE],
        next: [],
        isSelf: false,
        otherAdmins: 2,
        reason: "Rotating off",
      }),
    ).toEqual({ ok: true });

    expect(
      checkRoleChange({
        current: [ADMIN_ROLE],
        next: [],
        isSelf: false,
        otherAdmins: 0,
        reason: "Rotating off",
      }),
    ).toEqual({ ok: false, problem: "This is the only active Admin, so Lume would have none." });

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
