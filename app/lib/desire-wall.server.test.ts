import { describe, expect, test } from "vitest";

import type { Db } from "./db.server";
import { applyDesireWallMutation, loadDesireWall } from "./desire-wall.server";

/** A stand-in for the `sql` tag that records each query and answers from `responses` in order. */
function createQueryStub(responses: unknown[][] = []) {
  const queries: { sql: string; values: unknown[] }[] = [];
  let idx = 0;
  const tag = (strings: TemplateStringsArray, ...values: unknown[]) => {
    queries.push({ sql: strings.join("?").replace(/\s+/g, " ").trim(), values });
    return Promise.resolve(responses[idx++] ?? []);
  };
  return { db: tag as unknown as Db, queries };
}

const AUTHOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const D1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const D2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const liveRow = (id = D1, authorId = AUTHOR) => [{ id, authorId, scope: "global", status: "open" }];

describe("loadDesireWall", () => {
  test("lists only non-archived global notes by active authors, and skips links when empty", async () => {
    const { db, queries } = createQueryStub([[]]);
    const wall = await loadDesireWall(db, AUTHOR);
    expect(wall).toEqual({ desires: [], links: [] });
    expect(queries).toHaveLength(1);
    expect(queries[0]!.sql).toContain("p.status = 'active'");
    expect(queries[0]!.sql).toContain("d.status <> 'archived'");
    expect(queries[0]!.values).toContain("global");
  });
});

describe("applyDesireWallMutation permissions (DES-2)", () => {
  test("lets only the author or an Admin move a note", async () => {
    const other = createQueryStub([liveRow()]);
    const denied = await applyDesireWallMutation(other.db, { id: OTHER, isAdmin: false }, { intent: "move", desireId: D1, posX: 10, posY: 10 });
    expect(denied).toMatchObject({ ok: false, status: 403 });
    expect(other.queries.some((q) => q.sql.startsWith("update"))).toBe(false);

    const admin = createQueryStub([liveRow()]);
    const allowed = await applyDesireWallMutation(admin.db, { id: OTHER, isAdmin: true }, { intent: "move", desireId: D1, posX: 10, posY: 10 });
    expect(allowed.ok).toBe(true);
    expect(admin.queries[1]!.sql).toContain("update public.desires set pos_x");
  });

  test("refuses changes to archived or out-of-scope notes", async () => {
    const archived = createQueryStub([[{ id: D1, authorId: AUTHOR, scope: "global", status: "archived" }]]);
    expect(await applyDesireWallMutation(archived.db, { id: AUTHOR, isAdmin: false }, { intent: "vote", desireId: D1, on: true })).toMatchObject({ status: 404 });
    const circle = createQueryStub([[{ id: D1, authorId: AUTHOR, scope: "circle", status: "open" }]]);
    expect(await applyDesireWallMutation(circle.db, { id: AUTHOR, isAdmin: false }, { intent: "comment", desireId: D1, body: "hi" })).toMatchObject({ status: 404 });
  });

  test("a +1 is an idempotent insert, and removing it is a delete", async () => {
    const on = createQueryStub([liveRow()]);
    await applyDesireWallMutation(on.db, { id: OTHER, isAdmin: false }, { intent: "vote", desireId: D1, on: true });
    expect(on.queries[1]!.sql).toContain("on conflict (desire_id, profile_id) do nothing");
    expect(on.queries[1]!.values).toEqual([D1, OTHER]);

    const off = createQueryStub([liveRow()]);
    await applyDesireWallMutation(off.db, { id: OTHER, isAdmin: false }, { intent: "vote", desireId: D1, on: false });
    expect(off.queries[1]!.sql).toContain("delete from public.desire_votes");
  });

  test("refuses a duplicate link in either direction", async () => {
    const { db, queries } = createQueryStub([liveRow(D1), liveRow(D2), [{ fromDesireId: D2, toDesireId: D1 }]]);
    const result = await applyDesireWallMutation(db, { id: OTHER, isAdmin: false }, { intent: "link", fromDesireId: D1, toDesireId: D2 });
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(queries.some((q) => q.sql.startsWith("insert into public.desire_links"))).toBe(false);
  });

  test("lets only a comment's author or an Admin delete it", async () => {
    const comment = [{ id: "c", authorId: AUTHOR, desireId: D1 }];
    const denied = createQueryStub([comment]);
    expect(await applyDesireWallMutation(denied.db, { id: OTHER, isAdmin: false }, { intent: "delete_comment", commentId: "c" })).toMatchObject({ status: 403 });
    const own = createQueryStub([comment]);
    expect((await applyDesireWallMutation(own.db, { id: AUTHOR, isAdmin: false }, { intent: "delete_comment", commentId: "c" })).ok).toBe(true);
  });

  test("places a new note on the spiral when the poster gave no position", async () => {
    const { db, queries } = createQueryStub([[{ count: 0 }], [{ id: D1 }]]);
    const result = await applyDesireWallMutation(db, { id: AUTHOR, isAdmin: false }, {
      intent: "create", title: "Reading circle", body: "", category: "learning", color: "blue", posX: null, posY: null,
    });
    expect(result).toMatchObject({ ok: true, desireId: D1 });
    expect(queries[1]!.values).toEqual([AUTHOR, "Reading circle", "", "learning", "blue", 1500, 925]);
  });
});
