import { describe, expect, test } from "vitest";

import { createQueryStub } from "~/lib/test-query-stub";
import { createTestContext, TEST_SETTINGS } from "~/lib/test-services";
import { action } from "./postmark-suppressions";

const payload = { RecordType: "SubscriptionChange", MessageStream: "broadcast", Recipient: "a@example.org", SuppressSending: true };

async function send(body: string, { auth = "postmark:secret", expected = "postmark:secret" as string | null } = {}) {
  const { db, queries } = createQueryStub();
  const settings = { ...TEST_SETTINGS, postmarkWebhookAuth: expected };
  const { context } = createTestContext({ sql: db, services: { settings } });
  const request = new Request("https://lumenetwork.org/webhooks/postmark/suppressions", {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(auth)}` },
    body,
  });
  const response = (await action({ request, context } as never)) as Response;
  return { status: response.status, queries: queries.length };
}

describe("the Postmark suppressions webhook", () => {
  test("takes changes only from Postmark, and only ones it understands", async () => {
    expect(await send(JSON.stringify(payload))).toMatchObject({ status: 200 });
    expect(await send(JSON.stringify(payload), { auth: "postmark:guess" })).toEqual({ status: 401, queries: 0 });
    expect(await send(JSON.stringify(payload), { expected: null })).toEqual({ status: 503, queries: 0 });
    expect(await send("not json")).toEqual({ status: 400, queries: 0 });
    expect(await send(JSON.stringify({ ...payload, RecordType: "Bounce" }))).toEqual({ status: 400, queries: 0 });
  });
});
