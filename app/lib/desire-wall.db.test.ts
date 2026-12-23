import { expect, test } from "vitest";

import type { Db } from "./db.server";
import type { DesireWallMutation } from "./desire-wall";
import {
  applyDesireWallMutation,
  loadDesireDetail,
  loadDesireWall,
  loadMemberDesires,
  loadPromotableDesires,
} from "./desire-wall.server";
import { addMember, connectTestDb, describeDb } from "./test-db";

describeDb("changing the Desire Map, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  /** An author, another member and an Admin, each able to change the wall, and a note by the author. */
  async function setUp(sql: Db) {
    const as = async (name: string, isAdmin = false) => {
      const id = await addMember(sql, `${name}@example.org`, { displayName: name });
      return { id, change: (mutation: DesireWallMutation) => applyDesireWallMutation(sql, { id, isAdmin }, mutation) };
    };
    const author = await as("author");
    const other = await as("other");
    const admin = await as("admin", true);
    const post = async (title: string) => {
      const posted = await author.change({ intent: "create", title, body: "", category: "learning", color: "blue", posX: 10, posY: 20 });
      if (!posted.ok) throw new Error(posted.error);
      return posted.desireId!;
    };
    const note = async (id: string) => (await loadDesireWall(sql, other.id)).desires.find((d) => d.id === id);
    return { author, other, admin, post, note };
  }

  test("only its author or an Admin can edit, move or archive a note", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { author, other, admin, post, note } = await setUp(sql);
      const desireId = await post("A reading circle");
      const edit = { intent: "update", desireId, title: "Mine", body: "", category: "practice", color: "pink" } as const;
      const move = { intent: "move", desireId, posX: 300, posY: 400 } as const;

      for (const mutation of [edit, move, { intent: "archive", desireId } as const]) {
        expect(await other.change(mutation)).toMatchObject({ ok: false, status: 403 });
      }
      expect(await note(desireId)).toMatchObject({ title: "A reading circle", posX: 10, posY: 20, authorName: "author" });

      expect(await author.change(edit)).toMatchObject({ ok: true });
      expect(await admin.change(move)).toMatchObject({ ok: true });
      expect(await note(desireId)).toMatchObject({ title: "Mine", color: "pink", posX: 300, posY: 400 });

      await author.change({ intent: "archive", desireId });
      expect(await note(desireId)).toBeUndefined();
      expect(await loadMemberDesires(sql, author.id)).toEqual([]);
      expect(await loadPromotableDesires(sql, [desireId])).toEqual([]);
      // Nothing more can happen to it, even at the author's hand.
      for (const mutation of [edit, move, { intent: "vote", desireId, on: true } as const, { intent: "comment", desireId, body: "Hi" } as const]) {
        expect(await author.change(mutation)).toMatchObject({ ok: false, status: 404 });
      }
    });
  });

  test("anyone can +1 a note once, and take it back", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { other, admin, post, note } = await setUp(sql);
      const desireId = await post("A reading circle");
      await other.change({ intent: "vote", desireId, on: true });
      await other.change({ intent: "vote", desireId, on: true });
      expect(await note(desireId)).toMatchObject({ votes: 1, viewerVoted: true });
      expect((await loadDesireDetail(sql, desireId)).supporters).toEqual([{ id: other.id, name: "other" }]);

      // Taking a +1 back takes back only one's own, on that note.
      const second = await post("A walk");
      await admin.change({ intent: "vote", desireId, on: true });
      await other.change({ intent: "vote", desireId: second, on: true });
      await other.change({ intent: "vote", desireId, on: false });
      expect(await note(desireId)).toMatchObject({ votes: 1, viewerVoted: false });
      expect(await note(second)).toMatchObject({ votes: 1, viewerVoted: true });
    });
  });

  test("two notes link once, either way round, and only those involved or an Admin can unlink them", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { author, other, admin, post, note } = await setUp(sql);
      const [a, b] = [await post("A"), await post("B")];
      const links = async () => (await loadDesireWall(sql, other.id)).links.filter((link) => link.fromDesireId === a);

      expect(await admin.change({ intent: "link", fromDesireId: a, toDesireId: b })).toMatchObject({ ok: true });
      expect(await other.change({ intent: "link", fromDesireId: b, toDesireId: a })).toMatchObject({ ok: false, status: 409 });
      const [link] = await links();
      expect(link).toMatchObject({ toDesireId: b, createdBy: admin.id });

      expect(await other.change({ intent: "unlink", linkId: link!.id })).toMatchObject({ ok: false, status: 403 });
      expect(await author.change({ intent: "unlink", linkId: link!.id })).toMatchObject({ ok: true });
      expect(await links()).toEqual([]);
      expect(await admin.change({ intent: "unlink", linkId: link!.id })).toMatchObject({ ok: false, status: 404 });

      // A link goes from the wall with either of its notes.
      await admin.change({ intent: "link", fromDesireId: a, toDesireId: b });
      await author.change({ intent: "archive", desireId: b });
      expect(await note(a)).toBeDefined();
      expect(await links()).toEqual([]);
      expect(await admin.change({ intent: "link", fromDesireId: a, toDesireId: b })).toMatchObject({ ok: false, status: 404 });
    });
  });

  test("anyone can comment, and a comment's author or an Admin can delete it", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { author, other, post } = await setUp(sql);
      const desireId = await post("A reading circle");
      await other.change({ intent: "comment", desireId, body: "Count me in" });
      const comments = async () => (await loadDesireDetail(sql, desireId)).comments;
      const [comment] = await comments();
      expect(comment).toMatchObject({ authorName: "other", body: "Count me in" });

      // Posting the note doesn't make its comments the author's to delete.
      expect(await author.change({ intent: "delete_comment", commentId: comment!.id })).toMatchObject({ ok: false, status: 403 });
      expect(await other.change({ intent: "delete_comment", commentId: comment!.id })).toMatchObject({ ok: true, desireId });
      expect(await comments()).toEqual([]);
    });
  });

  test("a note posted without a place lands on the wall, and is on its author's profile", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { author, note } = await setUp(sql);
      const posted = await author.change({ intent: "create", title: "Anywhere", body: "", category: "general", color: "yellow", posX: null, posY: null });
      expect(await note((posted as { desireId: string }).desireId)).toMatchObject({ posX: expect.any(Number), posY: expect.any(Number) });
      expect(await loadMemberDesires(sql, author.id)).toMatchObject([{ title: "Anywhere", status: "open", votes: 0 }]);
    });
  });

  test("a note counts the +1s and comments it lists, from active members only", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { author, other, admin, post, note } = await setUp(sql);
      const desireId = await post("A reading circle");
      for (const member of [other, admin]) {
        await member.change({ intent: "vote", desireId, on: true });
        await member.change({ intent: "comment", desireId, body: "Count me in" });
      }
      await sql`update public.profiles set status = 'deactivated' where id = ${other.id}`;
      const { supporters, comments } = await loadDesireDetail(sql, desireId);
      expect([supporters.length, comments.length]).toEqual([1, 1]);
      expect((await loadDesireWall(sql, admin.id)).desires.find((d) => d.id === desireId)).toMatchObject({ votes: 1, commentCount: 1 });
      expect(await loadMemberDesires(sql, author.id)).toMatchObject([{ votes: 1 }]);
      expect(await note(desireId)).toBeDefined();
    });
  });

  test("a member's notes leave the wall with them", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { author, post, note } = await setUp(sql);
      const desireId = await post("A reading circle");
      await sql`update public.profiles set status = 'deactivated' where id = ${author.id}`;
      expect(await note(desireId)).toBeUndefined();
    });
  });
});
