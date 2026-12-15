import { describe, expect, test } from "vitest";

import {
  DEFAULT_EMAIL_CHOICES,
  isPostmarkStream,
  readEmailChoices,
  removeChoicesForStream,
} from "./email-choices";

describe("email-choices", () => {
  test("recognizes valid Postmark streams", () => {
    expect(isPostmarkStream("sign-in")).toBe(true);
    expect(isPostmarkStream("account-events")).toBe(true);
    expect(isPostmarkStream("notifications")).toBe(true);
    expect(isPostmarkStream("broadcasts")).toBe(true);
    expect(isPostmarkStream("marketing")).toBe(false);
  });

  test("canonicalizes submitted choices and removes choices by stream", () => {
    expect(readEmailChoices(["newsletter", "unknown", "direct_message"])).toEqual([
      "direct_message",
      "newsletter",
    ]);

    const afterUnsub = removeChoicesForStream(DEFAULT_EMAIL_CHOICES, "broadcasts");
    expect(afterUnsub).not.toContain("newsletter");
    expect(afterUnsub).not.toContain("circle_update");
    expect(afterUnsub).toContain("direct_message");
  });
});
