import { expect, test } from "vitest";

import { addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { createTestContext, postTo } from "~/lib/test-services";
import { action, loader } from "./invites";

describeDb("the Invites page, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("creates an invite, lists it, and revokes it", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "invites-page@example.org");
      const { context } = createTestContext({ viewerId, sql });
      const list = async () =>
        (await loader({ context, request: new Request("https://lumenetwork.org/invites") } as never)).invites;

      expect(await postTo(action, { intent: "create", note: "Hi" }, { context })).toMatchObject({ status: 400 });
      const created = await postTo(action, { intent: "create", note: "Come along", inviterStrength: "2" }, { context });
      expect(await list()).toMatchObject([{ code: (created.data as { createdCode: string }).createdCode, status: "active" }]);

      await postTo(action, { intent: "revoke", inviteId: (await list())[0]!.id }, { context });
      expect(await list()).toMatchObject([{ status: "revoked" }]);
    });
  });

  test("refuses an intent it doesn't know", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "invites-page@example.org");
      const { context } = createTestContext({ viewerId, sql });
      const answer = await postTo(action, { intent: "duplicate", note: "Come along" }, { context });
      expect(answer).toEqual({ status: 400, data: { error: "Unknown action." } });
    });
  });
});
