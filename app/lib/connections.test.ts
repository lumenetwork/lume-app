import { describe, expect, test } from "vitest";

import {
  CONNECTION_REASON_MAX,
  connectionStroke,
  normalizeConnectionReason,
  parseConnectionMutationForm,
} from "./connections";

describe("connections helpers", () => {
  test("normalizes whitespace and enforces reason length limit", () => {
    expect(normalizeConnectionReason("  Co-hosted   a Salon\n\tin 2024  ")).toBe(
      "Co-hosted a Salon in 2024",
    );
    expect(normalizeConnectionReason("x".repeat(CONNECTION_REASON_MAX + 50))).toHaveLength(
      CONNECTION_REASON_MAX,
    );
  });

  test("maps strengths 1-4 to ascending stroke widths and validates mutation forms", () => {
    expect(connectionStroke(1)).toBeLessThan(connectionStroke(4));

    const save = new FormData();
    save.set("intent", "save_connection");
    save.set("targetProfileId", "11111111-1111-4111-8111-111111111111");
    save.set("strength", "3");
    save.set("reason", "Practice pod peers");
    expect(parseConnectionMutationForm(save)).toEqual({
      ok: true,
      value: {
        action: "save",
        targetProfileId: "11111111-1111-4111-8111-111111111111",
        strength: 3,
        reason: "Practice pod peers",
      },
    });

    const bad = new FormData();
    bad.set("intent", "save_connection");
    bad.set("targetProfileId", "not-uuid");
    bad.set("strength", "9");
    expect(parseConnectionMutationForm(bad).ok).toBe(false);
  });
});
