import { expect, test } from "vitest";

import type { Db } from "~/lib/db.server";
import { addAuthUser, addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { ACTIVE_MEMBER, createTestContext } from "~/lib/test-services";
import { VISITOR_ACCESS } from "~/lib/viewer-access.server";
import { loader } from "./media";

const key = "00000000-0000-4000-8000-0000000ed1a0.png";

describeDb("serving uploaded files, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  async function open(sql: Db, viewer: Omit<Parameters<typeof createTestContext>[0], "sql"> = {}, name = key) {
    const stored = { body: "bytes", httpEtag: '"tag"' };
    const media = { get: async () => stored } as unknown as R2Bucket;
    const { context } = createTestContext({ ...viewer, sql, services: { media } });
    return loader({ context, params: { key: name } } as never);
  }

  const addMedia = (sql: Db, scope: string, filename = "a.png") => sql`
    insert into public.media_objects (r2_key, scope, filename, mime_type, byte_size)
    values (${key}, ${scope}, ${filename}, 'image/png', 5)
  `;

  test("members see what's shared with them, and no one else learns it exists", async () => {
    await inRolledBackTransaction(async (sql) => {
      await addMedia(sql, "members", "It's (mine) ロゴ.png");
      const viewerId = await addMember(sql, "media@example.org");

      const seen = await open(sql, { viewerId });
      expect(seen.status).toBe(200);
      expect(seen.headers.get("Cache-Control")).toBe("private, no-store");
      expect(seen.headers.get("Content-Disposition")).toBe(
        "inline; filename*=UTF-8''It%27s%20%28mine%29%20%E3%83%AD%E3%82%B4.png",
      );
      expect((await open(sql)).status).toBe(404);
      expect((await open(sql, { viewerId }, "00000000-0000-4000-8000-0000000ed1a1.png")).status).toBe(404);
      expect((await open(sql, { viewerId }, "secrets.txt")).status).toBe(404);
    });
  });

  test("public files are for everyone and cached; admin ones only for Admins", async () => {
    await inRolledBackTransaction(async (sql) => {
      await addMedia(sql, "public");
      expect((await open(sql)).headers.get("Cache-Control")).toContain("public");
      await sql`update public.media_objects set scope = 'admin' where r2_key = ${key}`;
      expect((await open(sql, { viewerId: "id", access: ACTIVE_MEMBER })).status).toBe(404);
      expect((await open(sql, { viewerId: "id", access: { ...ACTIVE_MEMBER, isAdmin: true } })).status).toBe(200);
    });
  });

  test("a returning member sees their own old photo before claiming it", async () => {
    await inRolledBackTransaction(async (sql) => {
      await addMedia(sql, "members");
      const email = "media-archive@example.org";
      await sql`
        insert into public.user_archive (legacy_id, email, display_name, avatar_r2_key)
        values ('media-test', ${email}, 'Rae', ${key})
      `;
      const viewerId = await addAuthUser(sql, email);
      const access = { ...VISITOR_ACCESS, status: "pending" as const };
      expect((await open(sql, { viewerId, email, access })).status).toBe(200);
      expect((await open(sql, { viewerId, email: "someone-else@example.org", access })).status).toBe(404);

      const other = "00000000-0000-4000-8000-0000000ed1a2.png";
      await sql`
        insert into public.media_objects (r2_key, scope, filename, mime_type, byte_size)
        values (${other}, 'members', 'b.png', 'image/png', 5)
      `;
      expect((await open(sql, { viewerId, email, access }, other)).status).toBe(404);
    });
  });
});
