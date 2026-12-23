import { expect, test } from "vitest";

import type { Db } from "./db.server";
import type { EventInput } from "./events";
import {
  cancelEvent,
  createEvent,
  eventHostNames,
  getEventForViewer,
  getEventRecord,
  listCalendarEvents,
  rsvpMemberIds,
  updateEvent,
} from "./events.server";
import { setRsvp } from "./rsvps.server";
import { addMember, connectTestDb, describeDb } from "./test-db";

const HOUR = 3_600_000;
const input = (startsAt: Date, changes: Partial<EventInput> = {}): EventInput => ({
  title: "Salon",
  description: "",
  category: "salon",
  startsAt,
  durationMinutes: 60,
  timezone: "America/Toronto",
  locationKind: "online",
  meetingUrl: null,
  venueText: null,
  isExternalCrosspost: false,
  externalUrl: null,
  originDesireIds: [],
  ...changes,
});

describeDb("the calendar's events, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  const addCohost = (tx: Db, eventId: string, profileId: string) =>
    tx`insert into public.event_cohosts (event_id, profile_id) values (${eventId}, ${profileId})`;

  test("lists what's under way or ahead, and My Schedule only what the member hosts or is going to", async () => {
    await inRolledBackTransaction(async (tx) => {
      const me = await addMember(tx, "cal-me@example.org");
      const host = await addMember(tx, "cal-host@example.org", { displayName: "", firstName: "Hana", lastName: "Host" });
      const now = new Date();
      const at = (hours: number) => new Date(now.getTime() + hours * HOUR);
      const over = await createEvent(tx, host, input(at(-2)));
      const underWay = await createEvent(tx, host, input(at(-0.5)));
      const going = await createEvent(tx, host, input(at(2)));
      const cohosting = await createEvent(tx, host, input(at(3)));
      const hosting = await createEvent(tx, me, input(at(4)));
      await setRsvp(tx, going, me, true);
      await addCohost(tx, cohosting, me);

      const list = async (mine: boolean, to: Date | null = null) =>
        (await listCalendarEvents(tx, me, { from: now, to, mine })).filter((e) => [me, host].includes(e.hostId!));

      const everything = await list(false);
      expect(everything.map((e) => e.id)).toEqual([underWay, going, cohosting, hosting]);
      expect(everything.map((e) => e.id)).not.toContain(over);
      expect(everything[1]).toMatchObject({ hostName: "Hana Host", rsvpCount: 1, viewerRsvp: true, viewerHosts: false });
      expect((await list(true)).map((e) => e.id)).toEqual([going, cohosting, hosting]);
      expect((await list(true)).map((e) => e.viewerHosts)).toEqual([false, true, true]);
      expect((await list(false, at(3))).map((e) => e.id)).toEqual([underWay, going]);
    });
  });

  test("an event names its host, co-hosts and the active members going", async () => {
    await inRolledBackTransaction(async (tx) => {
      const host = await addMember(tx, "ev-host@example.org", { displayName: "Hana Host" });
      const cohost = await addMember(tx, "ev-cohost@example.org", { displayName: "Cole Host" });
      const guest = await addMember(tx, "ev-guest@example.org", { displayName: "Gia Guest" });
      const eventId = await createEvent(tx, host, input(new Date(Date.now() + HOUR)));
      await addCohost(tx, eventId, cohost);
      await setRsvp(tx, eventId, guest, true);

      const view = (await getEventForViewer(tx, eventId, { id: guest, isAdmin: false }))!;
      expect(view).toMatchObject({
        host: { id: host, name: "Hana Host" },
        cohosts: [{ id: cohost, name: "Cole Host" }],
        attendees: [{ id: guest, name: "Gia Guest" }],
        access: { hasRsvp: true },
      });
      const record = (await getEventRecord(tx, eventId))!;
      expect(await eventHostNames(tx, record)).toEqual(["Hana Host", "Cole Host"]);
      expect(await rsvpMemberIds(tx, eventId)).toEqual([guest]);

      await tx`update public.profiles set status = 'deactivated' where id = ${guest}`;
      expect((await getEventForViewer(tx, eventId, { id: host, isAdmin: false }))!.attendees).toEqual([]);
      const listed = await listCalendarEvents(tx, host, { from: new Date(), to: null, mine: true });
      expect(listed.find((e) => e.id === eventId)).toMatchObject({ rsvpCount: 0 });
    });
  });

  test("an edit and a cancellation each date the event, which its invitations' SEQUENCE comes from", async () => {
    await inRolledBackTransaction(async (tx) => {
      const host = await addMember(tx, "dated-host@example.org");
      const eventId = await createEvent(tx, host, input(new Date(Date.now() + HOUR)));
      const updatedAt = async () => (await getEventRecord(tx, eventId))!.updatedAt.getTime();
      const created = await updatedAt();
      // The clock stands still within a transaction, so wind the event's date back before each change.
      const windBack = () => tx`update public.events set updated_at = updated_at - interval '1 hour' where id = ${eventId}`;

      for (const change of [() => updateEvent(tx, eventId, input(new Date(Date.now() + 2 * HOUR))), () => cancelEvent(tx, eventId)]) {
        await windBack();
        expect(await updatedAt()).toBeLessThan(created);
        await change();
        expect(await updatedAt()).toBe(created);
      }
    });
  });

  test("an edit keeps the desires it grew out of, and cancelling works once", async () => {
    await inRolledBackTransaction(async (tx) => {
      const host = await addMember(tx, "edit-host@example.org");
      const [desire] = await tx<{ id: string }[]>`
        insert into public.desires (author_id, title) values (${host}, 'A wish') returning id
      `;
      const startsAt = new Date(Date.now() + HOUR);
      const eventId = await createEvent(tx, host, input(startsAt, { originDesireIds: [desire!.id] }));

      await updateEvent(tx, eventId, input(startsAt, { title: "Renamed", locationKind: "in_person", venueText: "Here" }));
      expect(await getEventRecord(tx, eventId)).toMatchObject({
        title: "Renamed",
        venueText: "Here",
        startsAt,
        originDesireIds: [desire!.id],
      });

      expect(await cancelEvent(tx, eventId)).toBe(true);
      expect(await cancelEvent(tx, eventId)).toBe(false);
      expect((await getEventRecord(tx, eventId))!.status).toBe("cancelled");
      expect(await setRsvp(tx, eventId, host, true)).toMatchObject({ ok: false, status: 409 });
    });
  });
});
