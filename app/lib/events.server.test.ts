import { describe, expect, test } from "vitest";

import type { Db } from "./db.server";
import { getEventForViewer, listCalendarEvents, listFeedEvents } from "./events.server";
import { setRsvp } from "./rsvps.server";

function createQueryStub(responses: unknown[][] = []) {
  const queries: { sql: string; values: unknown[] }[] = [];
  let idx = 0;
  const tag = (strings: TemplateStringsArray, ...values: unknown[]) => {
    queries.push({ sql: strings.join("?").replace(/\s+/g, " ").trim(), values });
    return Promise.resolve(responses[idx++] ?? []);
  };
  return { db: tag as unknown as Db, queries };
}

const HOST = "11111111-1111-4111-8111-111111111111";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const EVENT = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const record = {
  id: EVENT,
  title: "Salon",
  description: "",
  category: "salon",
  startsAt: new Date("2027-03-17T16:00:00Z"),
  durationMinutes: 60,
  timezone: "America/Toronto",
  locationKind: "online",
  meetingUrl: "https://zoom.us/j/secret",
  venueText: null,
  isExternalCrosspost: false,
  externalUrl: null,
  circleId: null,
  hostId: HOST,
  status: "scheduled",
  originDesireIds: [],
  createdAt: new Date("2027-03-01T00:00:00Z"),
  updatedAt: new Date("2027-03-01T00:00:00Z"),
  cohostIds: [],
};

describe("meeting links never leak (CAL-4)", () => {
  test("calendar views and ICS feeds never select meeting_url", async () => {
    const list = createQueryStub([[]]);
    await listCalendarEvents(list.db, MEMBER, { from: new Date(), to: null, mine: false });
    expect(list.queries[0]!.sql).not.toContain("meeting_url");

    const feed = createQueryStub([[]]);
    await listFeedEvents(feed.db, { profileId: MEMBER, mine: false });
    expect(feed.queries[0]!.sql).not.toContain("meeting_url");
  });

  test("a member who hasn't RSVP'd gets the event without its link", async () => {
    const { db } = createQueryStub([[record], [{ id: HOST, name: "Host", role: "host" }]]);
    const view = await getEventForViewer(db, EVENT, { id: MEMBER, isAdmin: false });
    expect(view!.event.meetingUrl).toBeNull();
    expect(JSON.stringify(view)).not.toContain("secret");
  });

  test("a member who RSVP'd, and the host, get the link", async () => {
    const people = [
      { id: HOST, name: "Host", role: "host" },
      { id: MEMBER, name: "Member", role: "rsvp" },
    ];
    const rsvpd = createQueryStub([[record], people]);
    expect((await getEventForViewer(rsvpd.db, EVENT, { id: MEMBER, isAdmin: false }))!.event.meetingUrl).toBe(record.meetingUrl);
    const host = createQueryStub([[record], people]);
    expect((await getEventForViewer(host.db, EVENT, { id: HOST, isAdmin: false }))!.event.meetingUrl).toBe(record.meetingUrl);
  });

  test("nobody gets the link of a cancelled event", async () => {
    const { db } = createQueryStub([[{ ...record, status: "cancelled" }], [{ id: HOST, name: "Host", role: "host" }]]);
    expect((await getEventForViewer(db, EVENT, { id: HOST, isAdmin: true }))!.event.meetingUrl).toBeNull();
  });
});

describe("setRsvp (CAL-4)", () => {
  test("is an idempotent insert for an open event", async () => {
    const { db, queries } = createQueryStub([[{ open: true }], [{ "?column?": 1 }]]);
    expect(await setRsvp(db, EVENT, MEMBER, true)).toEqual({ ok: true, going: true, changed: true });
    expect(queries[1]!.sql).toContain("on conflict (event_id, profile_id) do nothing");
  });

  test("refuses new RSVPs once an event is cancelled or over, but still lets members leave", async () => {
    const closed = createQueryStub([[{ open: false }]]);
    expect(await setRsvp(closed.db, EVENT, MEMBER, true)).toMatchObject({ ok: false, status: 409 });
    const leave = createQueryStub([[{ open: false }]]);
    expect(await setRsvp(leave.db, EVENT, MEMBER, false)).toEqual({ ok: true, going: false, changed: false });
  });

  test("404s an unknown event", async () => {
    const { db } = createQueryStub([[]]);
    expect(await setRsvp(db, EVENT, MEMBER, true)).toMatchObject({ ok: false, status: 404 });
  });
});
