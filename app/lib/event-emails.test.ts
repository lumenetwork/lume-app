import { describe, expect, test } from "vitest";

import { eventInvitation, rsvpConfirmationEmail } from "./event-emails";

const event = {
  id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  title: "Winter Salon",
  description: "Bring a question.",
  startsAt: new Date("2027-01-21T17:00:00Z"),
  durationMinutes: 90,
  locationKind: "online",
  venueText: null,
  status: "scheduled" as const,
  updatedAt: new Date("2027-01-02T00:00:00Z"),
};
const recipient = { email: "ada@example.org", name: "Ada Lovelace", firstName: "Ada" };
const origin = "https://lumenetwork.org";

describe("rsvpConfirmationEmail", () => {
  const email = rsvpConfirmationEmail({ event, hostNames: ["Jen Berger"], recipient, zone: "America/Los_Angeles", origin });

  test("confirms in the member's time zone and links the event page, never the meeting", () => {
    expect(email.subject).toBe("You're going: Winter Salon, Thu, Jan 21");
    expect(email.textBody).toContain("Hi Ada,");
    expect(email.textBody).toContain("When: Thu, Jan 21, 2027, 9:00 AM – 10:30 AM PST");
    expect(email.textBody).toContain("Where: Online\nHost: Jen Berger");
    expect(email.textBody).toContain(`The event page has the meeting link:\n${origin}/events/${event.id}`);
    expect(email.textBody).toContain("https://calendar.google.com/calendar/render?");
    expect(email.textBody).toContain(`${origin}/settings/account`);
    expect(email.textBody).not.toContain("zoom");
  });

  test("attaches an invitation from admin@ to the member", () => {
    expect(email.attachments).toHaveLength(1);
    const [invite] = email.attachments;
    expect(invite!.contentType).toBe("text/calendar; charset=utf-8; method=REQUEST");
    const ics = invite!.content.replace(/\r\n /g, "");
    expect(ics).toContain("METHOD:REQUEST");
    expect(ics).toContain("ORGANIZER;CN=\"Lume Network\":mailto:admin@lumenetwork.org");
    expect(ics).toContain("mailto:ada@example.org");
    expect(ics).toContain(`URL:${origin}/events/${event.id}`);
  });

  test("an in-person event points to the page for details, not a meeting link", () => {
    const inPerson = rsvpConfirmationEmail({
      event: { ...event, locationKind: "in_person", venueText: "Toronto Public Library" },
      hostNames: [],
      recipient,
      zone: "America/Toronto",
      origin,
    });
    expect(inPerson.textBody).toContain("Where: In person · Toronto Public Library\n\nDetails are on the event page:");
  });
});

describe("eventInvitation", () => {
  test("a cancellation is a CANCEL invitation", () => {
    const cancel = eventInvitation({ ...event, status: "cancelled" }, recipient, "CANCEL", origin);
    expect(cancel.name).toBe("cancel.ics");
    expect(cancel.contentType).toContain("method=CANCEL");
    expect(cancel.content).toContain("METHOD:CANCEL");
  });
});
