import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  clearDevOutbox,
  getDevOutbox,
  sendPostmarkBatch,
  sendPostmarkEmail,
  verifyWebhookBasicAuth,
} from "./postmark.server";

beforeEach(() => {
  clearDevOutbox();
});

describe("sendPostmarkEmail / sendPostmarkBatch", () => {
  test("records simulated emails locally when serverToken is absent", async () => {
    const res = await sendPostmarkEmail(
      {
        from: "Lume Network <admin@lumenetwork.org>",
        to: "member@example.org",
        subject: "Welcome",
        textBody: "Hello!",
        stream: "account-events",
      },
      { serverToken: null },
    );

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.simulated).toBe(true);
    expect(getDevOutbox()).toHaveLength(1);
    expect(getDevOutbox()[0]?.stream).toBe("account-events");
  });

  test("rejects invalid recipient addresses before calling Postmark", async () => {
    const fetchMock = vi.fn();
    const res = await sendPostmarkEmail(
      {
        from: "admin@lumenetwork.org",
        to: "bad-address",
        subject: "Test",
        textBody: "Hi",
        stream: "broadcasts",
      },
      { serverToken: "pm-live-token" },
      fetchMock as unknown as typeof fetch,
    );
    expect(res).toEqual({ ok: false, status: 400, error: "Invalid recipient email address." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("sends explicit MessageStream and server token header when configured", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ MessageID: "msg-123" }), { status: 200 }),
    );
    const res = await sendPostmarkEmail(
      {
        from: "Lume Network <admin@lumenetwork.org>",
        to: "member@example.org",
        replyTo: "visitor@example.org",
        subject: "Contact inquiry",
        textBody: "Question",
        stream: "account-events",
      },
      { serverToken: "pm-live-token" },
      fetchMock as unknown as typeof fetch,
    );

    expect(res).toEqual({ ok: true, simulated: false, messageId: "msg-123" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect((init?.headers as Record<string, string>)["X-Postmark-Server-Token"]).toBe("pm-live-token");
    const payload = JSON.parse(String(init?.body));
    expect(payload.MessageStream).toBe("account-events");
    expect(payload.ReplyTo).toBe("visitor@example.org");
  });

  test("handles batch sending and per-item Postmark rejections", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          { ErrorCode: 0, MessageID: "m1" },
          { ErrorCode: 406, Message: "Inactive recipient" },
        ]),
        { status: 200 },
      ),
    );

    const results = await sendPostmarkBatch(
      [
        { from: "admin@lumenetwork.org", to: "a@example.org", subject: "Hi", textBody: "A", stream: "broadcasts" },
        { from: "admin@lumenetwork.org", to: "b@example.org", subject: "Hi", textBody: "B", stream: "broadcasts" },
      ],
      { serverToken: "pm-live-token" },
      fetchMock as unknown as typeof fetch,
    );

    expect(results).toEqual([
      { ok: true, simulated: false, messageId: "m1" },
      { ok: false, status: 422, error: "Inactive recipient" },
    ]);
  });
});

describe("verifyWebhookBasicAuth", () => {
  test("verifies valid Basic credentials and rejects wrong or missing headers", async () => {
    const validHeader = `Basic ${btoa("postmark:super-secret")}`;
    expect(await verifyWebhookBasicAuth(validHeader, "postmark:super-secret")).toBe(true);
    expect(await verifyWebhookBasicAuth(validHeader, "postmark:wrong-secret")).toBe(false);
    expect(await verifyWebhookBasicAuth("Bearer token", "postmark:super-secret")).toBe(false);
    expect(await verifyWebhookBasicAuth(null, "postmark:super-secret")).toBe(false);
    expect(await verifyWebhookBasicAuth(validHeader, null)).toBe(false);
  });
});
