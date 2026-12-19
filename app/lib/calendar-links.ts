/**
 * An event as calendar apps get it (CAL-5): in the live ICS feeds, a single event's .ics, emailed
 * invitations, and the "Add to Google Calendar" and "Add to Outlook.com" links. Each carries a link to the
 * event's page and never the meeting link, which only the page shows, and only to those allowed.
 */
import { LOCATION_KINDS, type EventStatus } from "~/lib/events";
import { toIcsUtc, type IcsEvent } from "~/lib/ics";

export type CalendarAppEvent = {
  id: string;
  title: string;
  description: string;
  startsAt: Date;
  durationMinutes: number;
  locationKind: string;
  venueText: string | null;
  status: EventStatus;
  updatedAt: Date;
};

// Links carry the description in their address, so a long one is cut short; the page has it all.
const LINK_DESCRIPTION_MAX = 1000;

const eventPage = (event: CalendarAppEvent, origin: string) => `${origin}/events/${event.id}`;

/** "Online", or "In person · Toronto Public Library": how calendar apps and emails name the place. */
export function eventLocation(event: Pick<CalendarAppEvent, "locationKind" | "venueText">): string {
  const kind = LOCATION_KINDS.find((l) => l.value === event.locationKind)?.label ?? "";
  return [kind, event.venueText ?? ""].filter(Boolean).join(" · ");
}

function description(event: CalendarAppEvent, origin: string, max = Infinity): string {
  const text = event.description.length > max ? `${event.description.slice(0, max).trimEnd()}…` : event.description;
  return `${text}${text ? "\n\n" : ""}Details, RSVP and meeting link: ${eventPage(event, origin)}`;
}

const endsAt = (event: CalendarAppEvent) => new Date(event.startsAt.getTime() + event.durationMinutes * 60_000);

export function toIcsEvent(event: CalendarAppEvent, origin: string): IcsEvent {
  return {
    uid: event.id,
    title: event.title,
    description: description(event, origin),
    startsAt: event.startsAt,
    durationMinutes: event.durationMinutes,
    location: eventLocation(event),
    url: eventPage(event, origin),
    status: event.status,
    updatedAt: event.updatedAt,
  };
}

/** Opens Google Calendar's new-event form filled in with the event, in UTC. */
export function googleCalendarUrl(event: CalendarAppEvent, origin: string): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${toIcsUtc(event.startsAt)}/${toIcsUtc(endsAt(event))}`,
    details: description(event, origin, LINK_DESCRIPTION_MAX),
    location: eventLocation(event),
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/**
 * Opens Outlook.com's new-event form filled in with the event. Microsoft doesn't document this
 * link; it's the form other sites use.
 */
export function outlookCalendarUrl(event: CalendarAppEvent, origin: string): string {
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: event.title,
    startdt: event.startsAt.toISOString(),
    enddt: endsAt(event).toISOString(),
    body: description(event, origin, LINK_DESCRIPTION_MAX),
    location: eventLocation(event),
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params}`;
}
