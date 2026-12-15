import { describe, expect, test } from "vitest";

import { mapPostmarkStream, parseSubscriptionChangePayload } from "./postmark-suppressions";

describe("postmark-suppressions webhook parser", () => {
  test("maps outbound alias to sign-in and rejects unknown streams", () => {
    expect(mapPostmarkStream("outbound")).toBe("sign-in");
    expect(mapPostmarkStream("broadcasts")).toBe("broadcasts");
    expect(mapPostmarkStream("unknown-stream")).toBeNull();
  });

  test("parses a valid SubscriptionChange payload and normalizes email", () => {
    const res = parseSubscriptionChangePayload({
      RecordType: "SubscriptionChange",
      MessageStream: "broadcasts",
      Recipient: "Member@Example.ORG ",
      SuppressSending: true,
      SuppressionReason: "HardBounce",
      Origin: "Recipient",
      ChangedAt: "2026-12-15T12:00:00Z",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.event.email).toBe("member@example.org");
      expect(res.event.stream).toBe("broadcasts");
      expect(res.event.suppressSending).toBe(true);
      expect(res.event.reason).toBe("HardBounce");
      expect(res.event.origin).toBe("Recipient");
    }
  });

  test("rejects malformed payloads or non-SubscriptionChange events", () => {
    expect(
      parseSubscriptionChangePayload({
        RecordType: "Bounce",
        MessageStream: "broadcasts",
        Recipient: "a@b.com",
        SuppressSending: true,
      }).ok,
    ).toBe(false);
  });
});
