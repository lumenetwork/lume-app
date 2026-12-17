import { describe, expect, test } from "vitest";

import {
  canEditEvent,
  canSeeMeetingUrl,
  eventChangeEmail,
  eventToFormFields,
  formatEventWhen,
  generateFeedToken,
  hashFeedToken,
  parseCalendarFilter,
  parseEventForm,
  parseFeedToken,
  scheduleChanged,
  withGatedMeetingUrl,
  type EventAccess,
} from "./events";

const HOST = "11111111-1111-4111-8111-111111111111";
const COHOST = "22222222-2222-4222-8222-222222222222";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const DESIRE = "44444444-4444-4444-8444-444444444444";

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const valid = {
  title: "Salon on developmental coaching",
  description: "Bring a question.",
  category: "salon",
  date: "2027-03-17",
  time: "12:00",
  timezone: "America/Toronto",
  durationMinutes: "90",
  locationKind: "online",
  meetingUrl: "https://zoom.us/j/123",
  venueText: "",
  externalUrl: "",
};

describe("parseEventForm", () => {
  test("turns the host's local date and time into a UTC instant", () => {
    const parsed = parseEventForm(form({ ...valid, originDesireIds: `${DESIRE},junk` }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.startsAt.toISOString()).toBe("2027-03-17T16:00:00.000Z");
    expect(parsed.value.meetingUrl).toBe("https://zoom.us/j/123");
    expect(parsed.value.venueText).toBeNull();
    expect(parsed.value.isExternalCrosspost).toBe(false);
    expect(parsed.value.originDesireIds).toEqual([DESIRE]);
  });

  test("follows daylight saving: the same clock time in winter is a different UTC hour", () => {
    const winter = parseEventForm(form({ ...valid, date: "2027-01-13" }));
    expect(winter.ok && winter.value.startsAt.toISOString()).toBe("2027-01-13T17:00:00.000Z");
  });

  test("rejects a clock time skipped by the spring-forward change", () => {
    const parsed = parseEventForm(form({ ...valid, date: "2027-03-14", time: "02:30" }));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.time).toMatch(/daylight saving/);
  });

  test("validates required fields, zone, length and links", () => {
    const parsed = parseEventForm(
      form({ ...valid, title: "", timezone: "Mars/Base", durationMinutes: "2", meetingUrl: "javascript:alert(1)" }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(Object.keys(parsed.errors).sort()).toEqual(["durationMinutes", "meetingUrl", "timezone", "title"]);
  });

  test("needs a venue in person, and drops the meeting link there", () => {
    expect(parseEventForm(form({ ...valid, locationKind: "in_person" })).ok).toBe(false);
    const parsed = parseEventForm(form({ ...valid, locationKind: "in_person", venueText: "Boulder Library" }));
    expect(parsed.ok && parsed.value.meetingUrl).toBeNull();
  });

  test("reads the cross-posted checkbox", () => {
    const parsed = parseEventForm(form({ ...valid, isExternalCrosspost: "on", externalUrl: "https://example.org/e" }));
    expect(parsed.ok && parsed.value.isExternalCrosspost).toBe(true);
  });
});

describe("eventToFormFields", () => {
  test("shows an event's start in its own zone", () => {
    const fields = eventToFormFields({
      title: "t", description: "", category: "salon", startsAt: new Date("2027-03-17T16:00:00Z"), durationMinutes: 60,
      timezone: "Europe/London", locationKind: "online", meetingUrl: null, venueText: null, isExternalCrosspost: false,
      externalUrl: null, originDesireIds: [],
    });
    expect(fields).toMatchObject({ date: "2027-03-17", time: "16:00", durationMinutes: "60" });
  });
});

describe("canSeeMeetingUrl", () => {
  const base: EventAccess = { viewerId: MEMBER, isAdmin: false, hostId: HOST, cohostIds: [COHOST], hasRsvp: false, status: "scheduled" };

  test("hides the link from signed-out visitors and members who haven't RSVP'd", () => {
    expect(canSeeMeetingUrl({ ...base, viewerId: null })).toBe(false);
    expect(canSeeMeetingUrl({ ...base, viewerId: null, hasRsvp: true })).toBe(false);
    expect(canSeeMeetingUrl(base)).toBe(false);
  });

  test("shows it to RSVP'd members, hosts, cohosts and Admins", () => {
    expect(canSeeMeetingUrl({ ...base, hasRsvp: true })).toBe(true);
    expect(canSeeMeetingUrl({ ...base, viewerId: HOST })).toBe(true);
    expect(canSeeMeetingUrl({ ...base, viewerId: COHOST })).toBe(true);
    expect(canSeeMeetingUrl({ ...base, isAdmin: true })).toBe(true);
  });

  test("hides it from everyone once the event is cancelled", () => {
    expect(canSeeMeetingUrl({ ...base, viewerId: HOST, status: "cancelled" })).toBe(false);
  });

  test("withGatedMeetingUrl strips the link from the payload", () => {
    const event = { id: "e", meetingUrl: "https://zoom.us/j/1" };
    expect(withGatedMeetingUrl(event, base).meetingUrl).toBeNull();
    expect(withGatedMeetingUrl(event, { ...base, hasRsvp: true }).meetingUrl).toBe("https://zoom.us/j/1");
  });
});

describe("canEditEvent", () => {
  test("allows hosts, cohosts and Admins only", () => {
    const base = { viewerId: MEMBER, isAdmin: false, hostId: HOST, cohostIds: [COHOST] };
    expect(canEditEvent(base)).toBe(false);
    expect(canEditEvent({ ...base, viewerId: HOST })).toBe(true);
    expect(canEditEvent({ ...base, viewerId: COHOST })).toBe(true);
    expect(canEditEvent({ ...base, isAdmin: true })).toBe(true);
    expect(canEditEvent({ ...base, viewerId: null, isAdmin: true })).toBe(false);
  });
});

describe("scheduleChanged and change emails", () => {
  const event = { title: "Salon", startsAt: new Date("2027-03-17T16:00:00Z"), durationMinutes: 60, timezone: "America/Toronto" };

  test("notices a new start or length, not other edits", () => {
    expect(scheduleChanged(event, { ...event })).toBe(false);
    expect(scheduleChanged(event, { ...event, durationMinutes: 90 })).toBe(true);
    expect(scheduleChanged(event, { ...event, startsAt: new Date("2027-03-17T17:00:00Z") })).toBe(true);
  });

  test("formats times in the event's zone", () => {
    expect(formatEventWhen(event, "America/Toronto")).toBe("Wed, Mar 17, 2027, 12:00 PM – 1:00 PM EDT");
  });

  test("writes rescheduled and cancelled emails with a link back", () => {
    expect(eventChangeEmail("cancelled", event, "https://x/events/1").subject).toBe("Cancelled: Salon");
    const moved = eventChangeEmail("rescheduled", event, "https://x/events/1");
    expect(moved.subject).toBe("New time: Salon");
    expect(moved.textBody).toContain("https://x/events/1");
  });
});

describe("feed tokens", () => {
  test("are long, URL-safe and unique, and hash to hex", async () => {
    const a = generateFeedToken();
    const b = generateFeedToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(await hashFeedToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashFeedToken(a)).toBe(await hashFeedToken(a));
  });

  test("parseFeedToken accepts tokens with or without .ics and rejects junk", () => {
    const token = generateFeedToken();
    expect(parseFeedToken(`${token}.ics`)).toBe(token);
    expect(parseFeedToken(token)).toBe(token);
    expect(parseFeedToken("../etc/passwd.ics")).toBeNull();
    expect(parseFeedToken("short.ics")).toBeNull();
    expect(parseFeedToken(null)).toBeNull();
  });
});

describe("parseCalendarFilter", () => {
  test("defaults to all", () => {
    expect(parseCalendarFilter("external")).toBe("external");
    expect(parseCalendarFilter("lume")).toBe("lume");
    expect(parseCalendarFilter("x")).toBe("all");
  });
});
