import { describe, expect, test } from "vitest";

import { normalizeEmail } from "./validation";

describe("normalizeEmail", () => {
  test("trims and lowercases valid addresses and rejects invalid ones", () => {
    expect(normalizeEmail("  Ada.Lovelace@Example.ORG ")).toBe("ada.lovelace@example.org");
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
    expect(normalizeEmail(`${"a".repeat(250)}@b.co`)).toBeNull();
  });
});
