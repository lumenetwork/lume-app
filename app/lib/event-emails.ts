/**
 * The email a member gets when they RSVP, and the calendar invitation it carries, which the event's
 * change and cancellation emails update. The invitation comes from admin@lumenetwork.org: Gmail's
 * Yes / No / Maybe on it sends a reply there and changes nothing in the app, so the email says to
 * use the event page. Neither carries the meeting link, only the event page's.
 */
import { eventLocation, googleCalendarUrl, outlookCalendarUrl, toIcsEvent, type CalendarAppEvent } from "~/lib/calendar-links";
import { formatEventWhen } from "~/lib/events";
import { buildIcsInvitation } from "~/lib/ics";
import type { EmailAttachment } from "~/lib/postmark.server";

export const INVITATION_ORGANIZER = { name: "Lume Network", email: "admin@lumenetwork.org" };

type Recipient = { email: string; name: string; firstName: string };

/** The event as an invitation file: REQUEST to offer or update it, CANCEL to withdraw it. */
export function eventInvitation(
  event: CalendarAppEvent,
  recipient: Pick<Recipient, "email" | "name">,
  method: "REQUEST" | "CANCEL",
  origin: string,
): EmailAttachment {
  return {
    name: method === "CANCEL" ? "cancel.ics" : "invite.ics",
    contentType: `text/calendar; charset=utf-8; method=${method}`,
    content: buildIcsInvitation(toIcsEvent(event, origin), {
      method,
      organizer: INVITATION_ORGANIZER,
      attendee: { email: recipient.email, name: recipient.name },
    }),
  };
}

/** "Wed, Jan 21" in the member's time zone, for a subject line. */
function shortDay(startsAt: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", month: "short", day: "numeric" }).format(startsAt);
}

export function rsvpConfirmationEmail(input: {
  event: CalendarAppEvent;
  hostNames: string[];
  recipient: Recipient;
  /** The member's time zone, for the times in the email. */
  zone: string;
  origin: string;
}): { subject: string; textBody: string; attachments: EmailAttachment[] } {
  const { event, hostNames, recipient, zone, origin } = input;
  const page = `${origin}/events/${event.id}`;
  const hosts = hostNames.length ? `${hostNames.length > 1 ? "Hosts" : "Host"}: ${hostNames.join(", ")}\n` : "";
  const pageLine = event.locationKind === "in_person" ? "Details are on the event page:" : "The event page has the meeting link:";

  const textBody = [
    `Hi ${recipient.firstName || recipient.name},`,
    `You're going to "${event.title}".`,
    `When: ${formatEventWhen(event, zone)}\nWhere: ${eventLocation(event)}\n${hosts}`.trimEnd(),
    `${pageLine}\n${page}`,
    `To add it to your calendar, use the attached invitation, or:\nGoogle Calendar: ${googleCalendarUrl(event, origin)}\nOutlook.com: ${outlookCalendarUrl(event, origin)}`,
    "If the time changes or the event is cancelled, we'll email you, and an invitation you've added will update itself.",
    "To change your RSVP, use the event page. Answering the invitation's Yes / No / Maybe doesn't change it.",
    `You can turn off these confirmations in My settings:\n${origin}/settings/account`,
    "Lume Network",
  ].join("\n\n");

  return {
    subject: `You're going: ${event.title}, ${shortDay(event.startsAt, zone)}`,
    textBody: `${textBody}\n`,
    attachments: [eventInvitation(event, recipient, "REQUEST", origin)],
  };
}
