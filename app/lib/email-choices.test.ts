import { describe, expect, test } from "vitest";

import {
  DEFAULT_EMAIL_CHOICES,
  isPostmarkStream,
  readEmailChoices,
  removeChoicesForStream,
} from "./email-choices";

describe("email-choices", () => {
  test("recognizes valid Postmark streams", () => {
    expect(isPostmarkStream("outbound")).toBe(true);
    expect(isPostmarkStream("notifications-stream")).toBe(true);
    expect(isPostmarkStream("broadcast")).toBe(true);
    expect(isPostmarkStream("notifications")).toBe(false);
    expect(isPostmarkStream("marketing")).toBe(false);
  });

  test("canonicalizes submitted choices and removes choices by stream", () => {
    expect(readEmailChoices(["newsletter", "unknown", "direct_message"])).toEqual([
      "direct_message",
      "newsletter",
    ]);

    const afterUnsub = removeChoicesForStream(DEFAULT_EMAIL_CHOICES, "broadcast");
    expect(afterUnsub).not.toContain("newsletter");
    expect(afterUnsub).not.toContain("circle_update");
    expect(afterUnsub).toContain("direct_message");
  });
});
