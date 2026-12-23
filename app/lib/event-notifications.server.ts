/**
 * The emails an event sends members. They go out once the change they're about is written, but within
 * the request's transaction (`services.server.ts`), so before it's committed. A failed send doesn't
 * undo the change: `sendEmail` answers with the failure rather than throwing.
 */
import type { RequestServices } from "~/context";
import { eventInvitation, rsvpConfirmationEmail } from "~/lib/event-emails";
import { type EventInput, eventChangeEmail, formatEventWhen } from "~/lib/events";
import { eventHostNames, getEventRecord, rsvpMemberIds } from "~/lib/events.server";
import { emailMembers } from "~/lib/notify.server";
import { getViewerZone } from "~/lib/viewer-zone.server";

type Sender = { services: RequestServices; request: Request; viewerId: string };

const originOf = (request: Request) => new URL(request.url).origin;

/**
 * Tells everyone who RSVP'd, except whoever made the change, that an event has a new time or is
 * cancelled, with the calendar invitation that updates or withdraws the one they have. Call it once
 * the change is written: the invitation's SEQUENCE has to come after the old one's.
 */
export async function notifyEventChange(
  { services, request, viewerId }: Sender,
  eventId: string,
  change: "rescheduled" | "cancelled",
): Promise<void> {
  const sql = services.db();
  const origin = originOf(request);
  const event = (await getEventRecord(sql, eventId))!;
  const going = await rsvpMemberIds(sql, eventId);
  await emailMembers(
    sql,
    services.sendEmail,
    going.filter((id) => id !== viewerId),
    { stream: "outbound", tag: `event-${change}` },
    (recipient) => ({
      ...eventChangeEmail(change, event, `${origin}/events/${eventId}`),
      attachments: [eventInvitation(event, recipient, change === "cancelled" ? "CANCEL" : "REQUEST", origin)],
    }),
  );
}

/**
 * Emails the member who just RSVP'd the event's details and a calendar invitation, unless they've
 * turned RSVP confirmations off.
 */
export async function sendRsvpConfirmation({ services, request, viewerId }: Sender, eventId: string): Promise<void> {
  const sql = services.db();
  const event = (await getEventRecord(sql, eventId))!;
  const hostNames = await eventHostNames(sql, event);
  const { zone } = await getViewerZone(sql, viewerId, request.headers.get("Cookie"));
  await emailMembers(
    sql,
    services.sendEmail,
    [viewerId],
    { stream: "notifications-stream", choice: "rsvp_confirmation", tag: "rsvp-confirmation" },
    (recipient) => rsvpConfirmationEmail({ event, hostNames, recipient, zone, origin: originOf(request) }),
  );
}

/** Tells the members who posted or +1'd a desire that an event is growing out of it. */
export async function notifyDesirePromoted(
  { services, request, viewerId }: Sender,
  event: Pick<EventInput, "title" | "startsAt" | "durationMinutes" | "timezone"> & { id: string },
  desires: { titles: string[]; memberIds: string[] },
): Promise<void> {
  const link = `${originOf(request)}/events/${event.id}`;
  const titles = desires.titles.map((title) => `"${title}"`).join(", ");
  await emailMembers(
    services.db(),
    services.sendEmail,
    desires.memberIds.filter((id) => id !== viewerId),
    { stream: "notifications-stream", choice: "desire_promoted", tag: "desire-promoted" },
    () => ({
      subject: `A desire you shared is happening: ${event.title}`,
      textBody: `A Lume member is hosting "${event.title}" (${formatEventWhen(event, event.timezone)}), growing out of a desire you posted or +1'd: ${titles}.\n\nRSVP here:\n${link}\n\nYou can turn these emails off in My settings.\n`,
    }),
  );
}
