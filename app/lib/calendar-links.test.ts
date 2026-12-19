import { describe, expect, test } from "vitest";

import { googleCalendarUrl, outlookCalendarUrl, toIcsEvent, type CalendarAppEvent } from "./calendar-links";

const origin = "https://lumenetwork.org";
const event: CalendarAppEvent & { meetingUrl: string } = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Salon: Kegan & Wilber",
  description: "Bring a question.",
  startsAt: new Date("2027-03-17T16:00:00Z"),
  durationMinutes: 90,
  locationKind: "hybrid",
  venueText: "The Commons, Porto",
  status: "scheduled",
  updatedAt: new Date("2027-03-01T00:00:00Z"),
  // Present on the record; must never reach a calendar app.
  meetingUrl: "https://zoom.us/j/secret",
};
const page = `${origin}/events/${event.id}`;

describe("calendar app links", () => {
  test("Google's link fills in the title, UTC times, place and the event page, not the meeting link", () => {
    const url = new URL(googleCalendarUrl(event, origin));
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Salon: Kegan & Wilber");
    expect(url.searchParams.get("dates")).toBe("20270317T160000Z/20270317T173000Z");
    expect(url.searchParams.get("location")).toBe("Hybrid · The Commons, Porto");
    expect(url.searchParams.get("details")).toBe(`Bring a question.\n\nDetails, RSVP and meeting link: ${page}`);
    expect(url.toString()).not.toContain("zoom");
  });

  test("Outlook.com's link fills in the same, with ISO times", () => {
    const url = new URL(outlookCalendarUrl(event, origin));
    expect(url.host).toBe("outlook.live.com");
    expect(url.searchParams.get("rru")).toBe("addevent");
    expect(url.searchParams.get("subject")).toBe("Salon: Kegan & Wilber");
    expect(url.searchParams.get("startdt")).toBe("2027-03-17T16:00:00.000Z");
    expect(url.searchParams.get("enddt")).toBe("2027-03-17T17:30:00.000Z");
    expect(url.searchParams.get("body")).toContain(page);
    expect(url.toString()).not.toContain("zoom");
  });

  test("a long description is cut short in links but kept whole in .ics", () => {
    const long = { ...event, description: "x".repeat(5000) };
    const details = new URL(googleCalendarUrl(long, origin)).searchParams.get("details")!;
    expect(details.length).toBeLessThan(1200);
    expect(details).toContain("…");
    expect(details).toContain(page);
    expect(toIcsEvent(long, origin).description).toContain("x".repeat(5000));
  });

  test("the .ics event links to the event page and leaves out the meeting link", () => {
    const ics = toIcsEvent(event, origin);
    expect(ics).toMatchObject({ uid: event.id, url: page, location: "Hybrid · The Commons, Porto" });
    expect(JSON.stringify(ics)).not.toContain("zoom");
  });
});
