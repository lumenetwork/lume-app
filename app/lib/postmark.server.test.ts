import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  clearDevOutbox,
  describeSendFailure,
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
        stream: "outbound",
      },
      { serverToken: null, allowDevOutbox: true },
    );

    expect(res.ok).toBe(true);
    if (res.ok) expect(res.simulated).toBe(true);
    expect(getDevOutbox()).toHaveLength(1);
    expect(getDevOutbox()[0]?.stream).toBe("outbound");
  });

  test("sends attachments as base64 of their UTF-8 text", async () => {
    const fetchFn = vi.fn(async () => Response.json({ MessageID: "m1" }));
    await sendPostmarkEmail(
      {
        from: "Lume Network <admin@lumenetwork.org>",
        to: "member@example.org",
        subject: "You're going",
        textBody: "Hello!",
        stream: "outbound",
        attachments: [{ name: "invite.ics", contentType: "text/calendar; method=REQUEST", content: "SUMMARY:Café" }],
      },
      { serverToken: "token", allowDevOutbox: false },
      fetchFn as unknown as typeof fetch,
    );
    const body = JSON.parse((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.Attachments).toEqual([
      { Name: "invite.ics", ContentType: "text/calendar; method=REQUEST", Content: Buffer.from("SUMMARY:Café").toString("base64") },
    ]);
  });

  test("fails each send without a serverToken when the dev outbox isn't allowed", async () => {
    const message = {
      from: "Lume Network <admin@lumenetwork.org>",
      to: "member@example.org",
      subject: "Welcome",
      textBody: "Hello!",
      stream: "outbound" as const,
    };
    const config = { serverToken: null, allowDevOutbox: false };
    const missing = { ok: false, status: 503, error: "Email isn't configured: POSTMARK_SERVER_TOKEN is not set." };

    expect(await sendPostmarkEmail(message, config)).toEqual(missing);
    expect(await sendPostmarkBatch([message, message], config)).toEqual([missing, missing]);
    expect(getDevOutbox()).toHaveLength(0);
  });

  test("rejects invalid recipient addresses before calling Postmark", async () => {
    const fetchMock = vi.fn();
    const res = await sendPostmarkEmail(
      {
        from: "admin@lumenetwork.org",
        to: "bad-address",
        subject: "Test",
        textBody: "Hi",
        stream: "broadcast",
      },
      { serverToken: "pm-live-token", allowDevOutbox: false },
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
        stream: "outbound",
      },
      { serverToken: "pm-live-token", allowDevOutbox: false },
      fetchMock as unknown as typeof fetch,
    );

    expect(res).toEqual({ ok: true, simulated: false, messageId: "msg-123" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect((init?.headers as Record<string, string>)["X-Postmark-Server-Token"]).toBe("pm-live-token");
    const payload = JSON.parse(String(init?.body));
    expect(payload.MessageStream).toBe("outbound");
    expect(payload.ReplyTo).toBe("visitor@example.org");
  });

  test("reports a network failure as a failed send instead of throwing", async () => {
    const message = {
      from: "admin@lumenetwork.org",
      to: "member@example.org",
      subject: "Hi",
      textBody: "Hello",
      stream: "outbound" as const,
    };
    const offline = (async () => {
      throw new TypeError("Network connection lost.");
    }) as typeof fetch;
    const config = { serverToken: "token", allowDevOutbox: false };
    const failure = { ok: false, status: 502, error: "Couldn't reach Postmark: Network connection lost." };

    expect(await sendPostmarkEmail(message, config, offline)).toEqual(failure);
    expect(await sendPostmarkBatch([message, message], config, offline)).toEqual([failure, failure]);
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
        { from: "admin@lumenetwork.org", to: "a@example.org", subject: "Hi", textBody: "A", stream: "broadcast" },
        { from: "admin@lumenetwork.org", to: "b@example.org", subject: "Hi", textBody: "B", stream: "broadcast" },
      ],
      { serverToken: "pm-live-token", allowDevOutbox: false },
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

describe("describeSendFailure", () => {
  test("keeps only Postmark's error code, since its message can name recipients", () => {
    const failure = {
      status: 422,
      error: JSON.stringify({
        ErrorCode: 406,
        Message: "You tried to send to recipient(s) that have been marked as inactive. Found inactive addresses: member@example.org.",
      }),
    };
    const described = describeSendFailure(failure, { stream: "outbound", tag: "application-received" });
    expect(described).toEqual({
      email: "send failed",
      stream: "outbound",
      tag: "application-received",
      status: 422,
      postmarkErrorCode: 406,
    });
    expect(JSON.stringify(described)).not.toContain("member@example.org");
  });

  test("keeps the app's own reasons, such as a missing token", () => {
    const failure = { status: 503, error: "Email isn't configured: POSTMARK_SERVER_TOKEN is not set." };
    expect(describeSendFailure(failure, { stream: "notifications-stream" })).toEqual({
      email: "send failed",
      stream: "notifications-stream",
      tag: null,
      status: 503,
      reason: "Email isn't configured: POSTMARK_SERVER_TOKEN is not set.",
    });
  });
});
