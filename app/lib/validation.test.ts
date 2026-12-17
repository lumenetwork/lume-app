import { describe, expect, test } from "vitest";

import { normalizeEmail, parseContactForm } from "./validation";

describe("normalizeEmail", () => {
  test("trims and lowercases valid addresses and rejects invalid ones", () => {
    expect(normalizeEmail("  Ada.Lovelace@Example.ORG ")).toBe("ada.lovelace@example.org");
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
    expect(normalizeEmail(`${"a".repeat(250)}@b.co`)).toBeNull();
  });
});

describe("parseContactForm", () => {
  test("parses valid submissions", () => {
    const form = new FormData();
    form.set("firstName", " Ada ");
    form.set("lastName", " Lovelace ");
    form.set("email", "Ada@Example.ORG");
    form.set("phone", "");
    form.set("message", "Curious about joining Lume Network's adult development inquiry.");

    const result = parseContactForm(form);
    expect(result).toEqual({
      ok: true,
      value: {
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@example.org",
        phone: null,
        message: "Curious about joining Lume Network's adult development inquiry.",
      },
    });
  });

  test("returns field errors on invalid input", () => {
    const form = new FormData();
    form.set("firstName", "");
    form.set("lastName", "Lovelace");
    form.set("email", "bad");
    form.set("message", "short");

    const result = parseContactForm(form);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.firstName).toBeTruthy();
      expect(result.errors.email).toBeTruthy();
      expect(result.errors.message).toBeTruthy();
    }
  });
});
