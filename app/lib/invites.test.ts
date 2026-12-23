import { describe, expect, test } from "vitest";

import {
  CODE_ALPHABET,
  deriveInviteStatus,
  generateInviteCode,
  INVITE_CODE_LENGTH,
  normalizeInviteCode,
  parseCreateInviteForm,
} from "./invites";

describe("invites helpers", () => {
  test("generates unambiguous 10-character codes and normalizes input", () => {
    const code = generateInviteCode();
    expect(code).toHaveLength(INVITE_CODE_LENGTH);
    for (const ch of code) expect(CODE_ALPHABET).toContain(ch);

    expect(normalizeInviteCode(` ${code.toLowerCase()} `)).toBe(code);
    expect(normalizeInviteCode("0000000000")).toBeNull();
    expect(normalizeInviteCode("SHORT")).toBeNull();
  });

  test("derives invite status in precedence order", () => {
    const future = new Date("2030-01-01T00:00:00Z");
    const past = new Date("2020-01-01T00:00:00Z");
    const now = new Date("2026-12-15T12:00:00Z");

    expect(deriveInviteStatus({ redeemedAt: now, revokedAt: null, expiresAt: future }, now)).toBe("redeemed");
    expect(deriveInviteStatus({ redeemedAt: null, revokedAt: now, expiresAt: future }, now)).toBe("revoked");
    expect(deriveInviteStatus({ redeemedAt: null, revokedAt: null, expiresAt: past }, now)).toBe("expired");
    expect(deriveInviteStatus({ redeemedAt: null, revokedAt: null, expiresAt: future }, now)).toBe("active");
  });

  test("validates create invite form", () => {
    const form = new FormData();
    form.set("note", "Lovely to invite you to Lume!");
    form.set("inviterStrength", "3");
    expect(parseCreateInviteForm(form)).toEqual({
      ok: true,
      value: { note: "Lovely to invite you to Lume!", inviterStrength: 3 },
    });

    form.set("note", "Hi");
    expect(parseCreateInviteForm(form).ok).toBe(false);
  });

  test("counts a note's line breaks as the page does", () => {
    const note = "a\n".repeat(249) + "zz";
    const form = new FormData();
    form.set("note", note.replaceAll("\n", "\r\n"));
    expect(parseCreateInviteForm(form)).toMatchObject({ ok: true, value: { note } });
  });
});
