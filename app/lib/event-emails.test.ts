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
    expect(email.textBody).toContain(`You can find the meeting link on the event page:\n${origin}/events/${event.id}`);
    expect(email.textBody).toContain("we'll email you. To change your RSVP, use the event page. Answering this invitation's Yes / No / Maybe doesn't change it (for now).");
    expect(email.textBody).toContain("You can turn off RSVP email confirmations on your settings page");
    expect(email.textBody.trimEnd().endsWith(`${origin}/settings/account`)).toBe(true);
    expect(email.textBody).toContain("use the attached invitation, or Add to calendar on the event page.");
    // Calendar apps' links run to hundreds of characters; a plain-text email would show them whole.
    expect(email.textBody).not.toContain("calendar.google.com");
    expect(email.textBody).toContain(`${origin}/settings/account`);
    expect(email.textBody).not.toContain("zoom");
  });

  test("its HTML names the calendar links instead of showing them whole", () => {
    expect(email.htmlBody).toContain(`<p>You can find the meeting link on <a href="${origin}/events/${event.id}" style="color:#542cff">the event page</a>.</p>`);
    expect(email.htmlBody).not.toContain("<p>Lume Network</p>");
    expect(email.htmlBody).toMatch(/<a href="https:\/\/calendar\.google\.com\/calendar\/render\?[^"]+" style="color:#542cff">add it to Google Calendar<\/a>/);
    expect(email.htmlBody).toMatch(/<a href="https:\/\/outlook\.live\.com\/[^"]+" style="color:#542cff">Outlook\.com<\/a>/);
    expect(email.htmlBody).toContain(`on your <a href="${origin}/settings/account" style="color:#542cff">settings page</a>.`);
  });

  test("escapes member-written text in the HTML", () => {
    const risky = rsvpConfirmationEmail({
      event: { ...event, title: `Salon <img src=x onerror=alert(1)> & "more"` },
      hostNames: ["<b>Eve</b>"],
      recipient: { ...recipient, firstName: "<i>Ada</i>" },
      zone: "UTC",
      origin,
    });
    expect(risky.htmlBody).toContain("<strong>Salon &lt;img src=x onerror=alert(1)&gt; &amp; &quot;more&quot;</strong>");
    expect(risky.htmlBody).toContain("&lt;b&gt;Eve&lt;/b&gt;");
    expect(risky.htmlBody).toContain("Hi &lt;i&gt;Ada&lt;/i&gt;,");
    expect(risky.htmlBody).not.toContain("<img");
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
    expect(inPerson.textBody).toContain("Where: In person · Toronto Public Library");
    expect(inPerson.textBody).toContain("You can find the details on the event page:");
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
