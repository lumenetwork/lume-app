/**
 * Event rules shared by the calendar's server code and pages (CAL-1..7): categories, the event
 * form, who may see a meeting link, when a change warrants an email, and live-feed tokens.
 */
import { parseDesireIdList } from "~/lib/desire-wall";
import { isChecked, readMultiline, readText } from "~/lib/form-fields";
import { currentZoneName, instantToZoned, isValidTimeZone, zonedToInstant } from "~/lib/zoned-time";

export const EVENT_CATEGORIES = [
  { value: "salon", label: "Salon" },
  { value: "workshop", label: "Workshop" },
  { value: "circle_meeting", label: "Circle meeting" },
  { value: "governance", label: "Governance" },
  { value: "social", label: "Social" },
  { value: "other", label: "Other" },
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number]["value"];

export const LOCATION_KINDS = [
  { value: "online", label: "Online" },
  { value: "in_person", label: "In person" },
  { value: "hybrid", label: "Hybrid" },
] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number]["value"];

export type EventStatus = "scheduled" | "cancelled";

export function categoryLabel(value: string): string {
  return EVENT_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

export const EVENT_TITLE_MAX = 160;
export const EVENT_DESCRIPTION_MAX = 8000;
export const EVENT_VENUE_MAX = 500;

export type EventInput = {
  title: string;
  description: string;
  category: EventCategory;
  startsAt: Date;
  durationMinutes: number;
  timezone: string;
  locationKind: LocationKind;
  meetingUrl: string | null;
  venueText: string | null;
  isExternalCrosspost: boolean;
  externalUrl: string | null;
  originDesireIds: string[];
};

export type EventFormFields = {
  title: string;
  description: string;
  category: string;
  date: string;
  time: string;
  timezone: string;
  durationMinutes: string;
  locationKind: string;
  meetingUrl: string;
  venueText: string;
  isExternalCrosspost: boolean;
  externalUrl: string;
  originDesireIds: string;
};

export type EventFormResult =
  | { ok: true; value: EventInput }
  | { ok: false; errors: Partial<Record<keyof EventFormFields, string>>; fields: EventFormFields };

/** An http(s) URL, or null when blank; "invalid" when it isn't one. */
function parseUrl(value: string): string | null | "invalid" {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "invalid";
  } catch {
    return "invalid";
  }
}

export function parseEventForm(form: FormData): EventFormResult {
  const fields: EventFormFields = {
    title: readText(form, "title").replace(/\s+/g, " "),
    description: readMultiline(form, "description"),
    category: readText(form, "category"),
    date: readText(form, "date"),
    time: readText(form, "time"),
    timezone: readText(form, "timezone"),
    durationMinutes: readText(form, "durationMinutes"),
    locationKind: readText(form, "locationKind"),
    meetingUrl: readText(form, "meetingUrl"),
    venueText: readText(form, "venueText"),
    isExternalCrosspost: isChecked(form, "isExternalCrosspost"),
    externalUrl: readText(form, "externalUrl"),
    originDesireIds: readText(form, "originDesireIds"),
  };
  const errors: Partial<Record<keyof EventFormFields, string>> = {};

  if (!fields.title) errors.title = "Give the event a title.";
  else if (fields.title.length > EVENT_TITLE_MAX) errors.title = `Keep the title under ${EVENT_TITLE_MAX} characters.`;
  if (fields.description.length > EVENT_DESCRIPTION_MAX) errors.description = `Keep the description under ${EVENT_DESCRIPTION_MAX.toLocaleString("en-US")} characters.`;

  const category = EVENT_CATEGORIES.find((c) => c.value === fields.category)?.value;
  if (!category) errors.category = "Choose a category.";
  const locationKind = LOCATION_KINDS.find((l) => l.value === fields.locationKind)?.value;
  if (!locationKind) errors.locationKind = "Choose where it happens.";

  if (!isValidTimeZone(fields.timezone)) errors.timezone = "Choose a time zone.";
  const duration = Number(fields.durationMinutes);
  if (!Number.isInteger(duration) || duration < 5 || duration > 1440) {
    errors.durationMinutes = "Length must be between 5 minutes and 24 hours.";
  }

  let startsAt: Date | null = null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date)) errors.date = "Choose a date.";
  else if (!/^\d{2}:\d{2}$/.test(fields.time)) errors.time = "Choose a start time.";
  else if (!errors.timezone) {
    try {
      const instant = zonedToInstant(fields.date, fields.time, fields.timezone);
      if (instant === "nonexistent") errors.time = "Clocks skip that time on that day (daylight saving). Pick another.";
      else startsAt = instant;
    } catch {
      errors.date = "Choose a real date.";
    }
  }

  const meetingUrl = parseUrl(fields.meetingUrl);
  if (meetingUrl === "invalid") errors.meetingUrl = "Enter a full meeting link starting with https://.";
  const externalUrl = parseUrl(fields.externalUrl);
  if (externalUrl === "invalid") errors.externalUrl = "Enter a full link starting with https://.";
  if (fields.venueText.length > EVENT_VENUE_MAX) errors.venueText = `Keep the venue under ${EVENT_VENUE_MAX} characters.`;
  if (locationKind && locationKind !== "online" && !fields.venueText) errors.venueText = "Say where people should go.";

  if (Object.keys(errors).length || !startsAt || !category || !locationKind) return { ok: false, errors, fields };

  return {
    ok: true,
    value: {
      title: fields.title,
      description: fields.description,
      category,
      startsAt,
      durationMinutes: duration,
      timezone: fields.timezone,
      locationKind,
      meetingUrl: locationKind === "in_person" ? null : (meetingUrl as string | null),
      venueText: locationKind === "online" ? null : fields.venueText,
      isExternalCrosspost: fields.isExternalCrosspost,
      externalUrl: externalUrl as string | null,
      originDesireIds: parseDesireIdList(fields.originDesireIds),
    },
  };
}

/** The form's starting values for an existing event, in the event's own zone. */
export function eventToFormFields(event: {
  title: string;
  description: string;
  category: string;
  startsAt: Date;
  durationMinutes: number;
  timezone: string;
  locationKind: string;
  meetingUrl: string | null;
  venueText: string | null;
  isExternalCrosspost: boolean;
  externalUrl: string | null;
  originDesireIds: string[];
}): EventFormFields {
  const { date, time } = instantToZoned(event.startsAt, event.timezone);
  return {
    title: event.title,
    description: event.description,
    category: event.category,
    date,
    time,
    timezone: currentZoneName(event.timezone),
    durationMinutes: String(event.durationMinutes),
    locationKind: event.locationKind,
    meetingUrl: event.meetingUrl ?? "",
    venueText: event.venueText ?? "",
    isExternalCrosspost: event.isExternalCrosspost,
    externalUrl: event.externalUrl ?? "",
    originDesireIds: event.originDesireIds.join(","),
  };
}

export type EventAccess = {
  viewerId: string | null;
  isAdmin: boolean;
  /** Null once the host's account is deleted. */
  hostId: string | null;
  cohostIds: readonly string[];
  hasRsvp: boolean;
  status: EventStatus;
};

export function isEventHost(access: Pick<EventAccess, "viewerId" | "hostId" | "cohostIds">): boolean {
  return Boolean(access.viewerId) && (access.viewerId === access.hostId || access.cohostIds.includes(access.viewerId!));
}

/** Hosts, cohosts and Admins may edit or cancel an event. */
export function canEditEvent(access: Pick<EventAccess, "viewerId" | "isAdmin" | "hostId" | "cohostIds">): boolean {
  return Boolean(access.viewerId) && (access.isAdmin || isEventHost(access));
}

/**
 * Whether the viewer may see an event's meeting link (CAL-4): only for a scheduled event, and only
 * its hosts, Admins, and members who have RSVP'd. Signed-out visitors and feeds never get it.
 */
export function canSeeMeetingUrl(access: EventAccess): boolean {
  if (!access.viewerId || access.status !== "scheduled") return false;
  return access.isAdmin || access.hasRsvp || isEventHost(access);
}

/** An event with its meeting link removed unless the viewer may see it. */
export function withGatedMeetingUrl<T extends { meetingUrl: string | null }>(event: T, access: EventAccess): T {
  return canSeeMeetingUrl(access) ? event : { ...event, meetingUrl: null };
}

/** Whether an edit moved an event's time or length, which RSVP'd members are emailed about (CAL-5). */
export function scheduleChanged(
  before: { startsAt: Date; durationMinutes: number },
  after: { startsAt: Date; durationMinutes: number },
): boolean {
  return before.startsAt.getTime() !== after.startsAt.getTime() || before.durationMinutes !== after.durationMinutes;
}

export function eventEndsAt(event: { startsAt: Date; durationMinutes: number }): Date {
  return new Date(event.startsAt.getTime() + event.durationMinutes * 60_000);
}

/** "Wed, Mar 17, 2027, 12:00 – 1:30 PM EDT": an event's date and times in `zone`. */
export function formatEventWhen(event: { startsAt: Date; durationMinutes: number }, zone: string): string {
  const start = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(event.startsAt);
  const end = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(eventEndsAt(event));
  return `${start} – ${end}`;
}

/** The text of the email RSVP'd members get when an event moves or is cancelled. */
export function eventChangeEmail(
  kind: "rescheduled" | "cancelled",
  event: { title: string; startsAt: Date; durationMinutes: number; timezone: string },
  link: string,
): { subject: string; textBody: string } {
  if (kind === "cancelled") {
    return {
      subject: `Cancelled: ${event.title}`,
      textBody: `The event you RSVP'd to, "${event.title}", planned for ${formatEventWhen(event, event.timezone)}, has been cancelled.\n\n${link}\n\nIf you added the event's invitation to your calendar, the attached cancellation removes it.\n`,
    };
  }
  return {
    subject: `New time: ${event.title}`,
    textBody: `The event you RSVP'd to, "${event.title}", has a new time:\n\n${formatEventWhen(event, event.timezone)}\n\nSee the details and your own time zone here:\n${link}\n\nIf you added the event's invitation to your calendar, the attached one updates it.\n`,
  };
}

/**
 * A new random feed token: 15 bytes as 20 base64url characters, 120 bits, about a random UUID's
 * worth. Far beyond guessing at the feed URLs, which expose only events without meeting links.
 */
export function generateFeedToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The token in a feed address such as `/calendar/my/<token>.ics`, or null if it isn't one. */
export function parseFeedToken(value: string | null | undefined): string | null {
  if (!value) return null;
  const token = value.endsWith(".ics") ? value.slice(0, -4) : value;
  return /^[A-Za-z0-9_-]{20}$/.test(token) ? token : null;
}
