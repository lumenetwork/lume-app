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
}): { subject: string; textBody: string; htmlBody: string; attachments: EmailAttachment[] } {
  const { event, hostNames, recipient, zone, origin } = input;
  const page = `${origin}/events/${event.id}`;
  const settings = `${origin}/settings/account`;
  const greeting = `Hi ${recipient.firstName || recipient.name},`;
  const when = formatEventWhen(event, zone);
  const where = eventLocation(event);
  const hostLabel = hostNames.length > 1 ? "Hosts" : "Host";
  const inPerson = event.locationKind === "in_person";
  const updates = "If the time changes or the event is cancelled, we'll email you.";
  const replies = "Answering the invitation's Yes / No / Maybe doesn't change it.";

  // The text part, for mail apps that don't show HTML. It leaves out the calendar apps' links,
  // which run to hundreds of characters when shown whole; the event page has them.
  const textBody = [
    greeting,
    `You're going to "${event.title}".`,
    `When: ${when}\nWhere: ${where}${hostNames.length ? `\n${hostLabel}: ${hostNames.join(", ")}` : ""}`,
    `${inPerson ? "Details are on the event page:" : "The event page has the meeting link:"}\n${page}`,
    "To add it to your calendar, use the attached invitation, or Add to calendar on the event page.",
    updates,
    `To change your RSVP, use the event page. ${replies}`,
    `You can turn off these confirmations in My settings:\n${settings}`,
    "Lume Network",
  ].join("\n\n");

  const link = (href: string, text: string) => `<a href="${escapeHtml(href)}" style="color:#542cff">${escapeHtml(text)}</a>`;
  const htmlBody = [
    `<p>${escapeHtml(greeting)}</p>`,
    `<p>You're going to <strong>${escapeHtml(event.title)}</strong>.</p>`,
    `<p><strong>When:</strong> ${escapeHtml(when)}<br><strong>Where:</strong> ${escapeHtml(where)}${
      hostNames.length ? `<br><strong>${hostLabel}:</strong> ${escapeHtml(hostNames.join(", "))}` : ""
    }</p>`,
    `<p>${link(page, "Open the event page")}${inPerson ? " for the details." : ", which has the meeting link."}</p>`,
    `<p>To add it to your calendar, use the attached invitation, or ${link(googleCalendarUrl(event, origin), "add it to Google Calendar")} or ${link(outlookCalendarUrl(event, origin), "Outlook.com")}.</p>`,
    `<p>${escapeHtml(updates)}</p>`,
    `<p>To change your RSVP, use the ${link(page, "event page")}. ${escapeHtml(replies)}</p>`,
    `<p>You can turn off these confirmations in ${link(settings, "My settings")}.</p>`,
    "<p>Lume Network</p>",
  ].join("\n");

  return {
    subject: `You're going: ${event.title}, ${shortDay(event.startsAt, zone)}`,
    textBody: `${textBody}\n`,
    htmlBody: `<!DOCTYPE html>\n<html><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#282731">\n${htmlBody}\n</body></html>\n`,
    attachments: [eventInvitation(event, recipient, "REQUEST", origin)],
  };
}

/** Escapes text for HTML, including attribute values in double quotes. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
