import { describe, expect, test } from "vitest";

import { parseSubscriptionChangePayload } from "./email-suppressions.server";

describe("postmark-suppressions webhook parser", () => {
  test("rejects streams the Postmark server doesn't have", () => {
    const payload = {
      RecordType: "SubscriptionChange",
      Recipient: "member@example.org",
      SuppressSending: true,
    };
    expect(parseSubscriptionChangePayload({ ...payload, MessageStream: "outbound" }).ok).toBe(true);
    expect(parseSubscriptionChangePayload({ ...payload, MessageStream: "unknown-stream" })).toEqual({
      ok: false,
      error: "Unknown MessageStream.",
    });
  });

  test("parses a valid SubscriptionChange payload and normalizes email", () => {
    const res = parseSubscriptionChangePayload({
      RecordType: "SubscriptionChange",
      MessageStream: "broadcast",
      Recipient: "Member@Example.ORG ",
      SuppressSending: true,
      SuppressionReason: "HardBounce",
      Origin: "Recipient",
      ChangedAt: "2026-12-15T12:00:00Z",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.event.email).toBe("member@example.org");
      expect(res.event.stream).toBe("broadcast");
      expect(res.event.suppressSending).toBe(true);
      expect(res.event.reason).toBe("HardBounce");
      expect(res.event.origin).toBe("Recipient");
    }
  });

  test("rejects malformed payloads or non-SubscriptionChange events", () => {
    expect(
      parseSubscriptionChangePayload({
        RecordType: "Bounce",
        MessageStream: "broadcast",
        Recipient: "a@b.com",
        SuppressSending: true,
      }).ok,
    ).toBe(false);
  });
});
