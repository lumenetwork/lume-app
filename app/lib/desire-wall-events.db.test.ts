import { describe, expect, test } from "vitest";

import type { Db } from "./db.server";
import { applyDesireWallMutation, loadDesireWall, promoteDesiresToEvent } from "./desire-wall.server";
import {
  createEvent,
  findFeedOwner,
  getEventForViewer,
  getEventRecord,
  getOrCreateCalendarToken,
  listFeedEvents,
  resetCalendarToken,
} from "./events.server";
import { setRsvp } from "./rsvps.server";
import { connectTestDb, testDbReachable } from "./test-db";

const describeDb = (await testDbReachable()) ? describe : describe.skip;

describeDb("Desire Map and events against Postgres (M6, M7)", () => {
  const { inRolledBackTransaction } = connectTestDb();

  async function member(tx: Db, email: string, status = "active") {
    const [user] = await tx<{ id: string }[]>`
      insert into auth.users (id, email, aud, role)
      values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated')
      returning id
    `;
    await tx`
      insert into public.profiles (id, email, first_name, last_name, display_name, status)
      values (${user!.id}, ${email}, 'Test', 'Member', ${email}, ${status})
    `;
    return user!.id;
  }

  const input = (startsAt: Date) => ({
    title: "Salon",
    description: "",
    category: "salon" as const,
    startsAt,
    durationMinutes: 60,
    timezone: "America/Toronto",
    locationKind: "online" as const,
    meetingUrl: "https://zoom.us/j/secret",
    venueText: null,
    isExternalCrosspost: false,
    externalUrl: null,
    originDesireIds: [],
  });

  test("+1 is idempotent, links are unique either way round, and promotion schedules the note", async () => {
    await inRolledBackTransaction(async (tx) => {
      const author = await member(tx, "desire-author@example.org");
      const fan = await member(tx, "desire-fan@example.org");
      const a = await applyDesireWallMutation(tx, { id: author, isAdmin: false }, {
        intent: "create", title: "Reading circle", body: "", category: "learning", color: "blue", posX: 100, posY: 100,
      });
      const b = await applyDesireWallMutation(tx, { id: author, isAdmin: false }, {
        intent: "create", title: "Practice group", body: "", category: "practice", color: "green", posX: 400, posY: 100,
      });
      const d1 = (a as { desireId: string }).desireId;
      const d2 = (b as { desireId: string }).desireId;

      for (let i = 0; i < 3; i++) await applyDesireWallMutation(tx, { id: fan, isAdmin: false }, { intent: "vote", desireId: d1, on: true });
      const wall = await loadDesireWall(tx, fan);
      expect(wall.desires.find((d) => d.id === d1)).toMatchObject({ votes: 1, viewerVoted: true });

      expect((await applyDesireWallMutation(tx, { id: fan, isAdmin: false }, { intent: "link", fromDesireId: d1, toDesireId: d2 })).ok).toBe(true);
      expect(await applyDesireWallMutation(tx, { id: fan, isAdmin: false }, { intent: "link", fromDesireId: d2, toDesireId: d1 })).toMatchObject({ ok: false, status: 409 });

      const eventId = await createEvent(tx, fan, { ...input(new Date(Date.now() + 86_400_000)), originDesireIds: [d1] });
      // uuid[] columns come back as arrays.
      expect((await getEventRecord(tx, eventId))!).toMatchObject({ originDesireIds: [d1], cohostIds: [] });
      const promoted = await promoteDesiresToEvent(tx, [d1], eventId);
      expect(promoted.memberIds.sort()).toEqual([author, fan].sort());
      const [row] = await tx<{ status: string; promotedEventId: string }[]>`
        select status, promoted_event_id as "promotedEventId" from public.desires where id = ${d1}
      `;
      expect(row).toEqual({ status: "scheduled", promotedEventId: eventId });
    });
  });

  test("only RSVP'd members and hosts see the meeting link, and feeds never carry it", async () => {
    await inRolledBackTransaction(async (tx) => {
      const host = await member(tx, "event-host@example.org");
      const guest = await member(tx, "event-guest@example.org");
      const eventId = await createEvent(tx, host, input(new Date(Date.now() + 86_400_000)));

      expect((await getEventForViewer(tx, eventId, { id: guest, isAdmin: false }))!.event.meetingUrl).toBeNull();
      expect(await setRsvp(tx, eventId, guest, true)).toEqual({ ok: true, going: true, changed: true });
      expect(await setRsvp(tx, eventId, guest, true)).toEqual({ ok: true, going: true, changed: false });
      const [{ count }] = await tx<{ count: number }[]>`select count(*)::int as count from public.event_rsvps where event_id = ${eventId}`;
      expect(count).toBe(1);
      expect((await getEventForViewer(tx, eventId, { id: guest, isAdmin: false }))!.event.meetingUrl).toBe("https://zoom.us/j/secret");

      const feed = await listFeedEvents(tx, { profileId: guest, mine: true });
      expect(feed.map((e) => e.id)).toContain(eventId);
      expect(JSON.stringify(feed)).not.toContain("secret");
    });
  });

  test("My Schedule keeps all of a member's history; the all-events feed goes back a year", async () => {
    await inRolledBackTransaction(async (tx) => {
      const host = await member(tx, "feed-window-host@example.org");
      const other = await member(tx, "feed-window-other@example.org");
      const day = 86_400_000;
      const old = await createEvent(tx, host, input(new Date(Date.now() - 2 * 365 * day)));
      const recent = await createEvent(tx, host, input(new Date(Date.now() - 300 * day)));
      const othersOld = await createEvent(tx, other, input(new Date(Date.now() - 2 * 365 * day)));

      const mine = (await listFeedEvents(tx, { profileId: host, mine: true })).map((e) => e.id);
      expect(mine).toEqual(expect.arrayContaining([old, recent]));
      expect(mine).not.toContain(othersOld);

      const all = (await listFeedEvents(tx, { profileId: host, mine: false })).map((e) => e.id);
      expect(all).toContain(recent);
      expect(all).not.toContain(old);
      expect(all).not.toContain(othersOld);
    });
  });

  test("feed tokens are made once, resolve to their member, stop after a reset, and stop on deactivation", async () => {
    await inRolledBackTransaction(async (tx) => {
      const owner = await member(tx, "feed-owner@example.org");
      const first = await getOrCreateCalendarToken(tx, owner);
      expect(await getOrCreateCalendarToken(tx, owner)).toBe(first);
      expect(await findFeedOwner(tx, first)).toBe(owner);
      const second = await resetCalendarToken(tx, owner);
      expect(second).not.toBe(first);
      expect(await getOrCreateCalendarToken(tx, owner)).toBe(second);
      expect(await findFeedOwner(tx, first)).toBeNull();
      expect(await findFeedOwner(tx, second)).toBe(owner);
      await tx`update public.profiles set status = 'deactivated' where id = ${owner}`;
      expect(await findFeedOwner(tx, second)).toBeNull();
    });
  });
});
