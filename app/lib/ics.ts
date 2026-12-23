/**
 * Serializes events as an iCalendar (RFC 5545) feed for calendar apps to subscribe to (CAL-6).
 * Times are written in UTC, text is escaped, and long lines are folded at 75 octets.
 */
import { eventEndsAt } from "~/lib/events";

export type IcsEvent = {
  uid: string;
  title: string;
  description: string;
  startsAt: Date;
  durationMinutes: number;
  location: string;
  url: string;
  status: "scheduled" | "cancelled";
  updatedAt: Date;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** "20270317T160000Z" for an instant. */
export function toIcsUtc(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/** Escapes a TEXT value: backslashes, semicolons, commas and line breaks (RFC 5545 §3.3.11). */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();

/**
 * Folds a content line so no line is longer than 75 octets, continuing on lines that start with a
 * space (RFC 5545 §3.1). Never splits a multi-byte character.
 */
export function foldIcsLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    // Continuation lines spend one octet on their leading space.
    const limit = parts.length === 0 ? 75 : 74;
    if (size + bytes > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

// Every feed, file and invitation names an event by the same UID, so calendar apps know it's one event.
const UID_DOMAIN = "lumenetwork.org";

const toFile = (lines: string[]) => `${lines.map(foldIcsLine).join("\r\n")}\r\n`;

/** One VEVENT. `extra` adds properties only some files carry. */
function eventLines(
  event: IcsEvent,
  { now = new Date(), title = event.title, cancelled = event.status === "cancelled", extra = [] }: {
    now?: Date;
    title?: string;
    cancelled?: boolean;
    extra?: string[];
  },
): string[] {
  return [
    "BEGIN:VEVENT",
    `UID:event-${event.uid}@${UID_DOMAIN}`,
    `DTSTAMP:${toIcsUtc(now)}`,
    `LAST-MODIFIED:${toIcsUtc(event.updatedAt)}`,
    `DTSTART:${toIcsUtc(event.startsAt)}`,
    `DTEND:${toIcsUtc(eventEndsAt(event))}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(event.description)}`,
    `LOCATION:${escapeIcsText(event.location)}`,
    `URL:${event.url}`,
    ...extra,
    `STATUS:${cancelled ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
  ];
}

/** Events as a calendar to subscribe to or open. A cancelled one stays, and says so in its title. */
export function buildIcsCalendar(events: readonly IcsEvent[], { name, now }: { name: string; now?: Date }): string {
  return toFile([
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lume Network//Members Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(name)}`,
    "X-PUBLISHED-TTL:PT1H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    ...events.flatMap((event) =>
      eventLines(event, { now, title: event.status === "cancelled" ? `Cancelled: ${event.title}` : event.title }),
    ),
    "END:VCALENDAR",
  ]);
}

/**
 * Quotes a parameter value such as a display name. A quoted value can't hold a double quote or a
 * control character (RFC 5545 §3.1), and a line break in a name would start a new line of the file.
 */
const quoteParam = (value: string) =>
  `"${value.replace(/"/g, "'").replace(/[\u0000-\u001f\u007f]+/g, " ").trim()}"`;

// SEQUENCE counts an event's revisions. It's the event's last change in seconds since this date, so
// every later edit gives a higher number without a counter in the database.
const SEQUENCE_EPOCH = Date.UTC(2026, 0, 1);

export function icsSequence(updatedAt: Date): number {
  return Math.max(0, Math.floor((updatedAt.getTime() - SEQUENCE_EPOCH) / 1000));
}

/**
 * One event as an email invitation (iTIP, RFC 5546): METHOD:REQUEST offers or updates it in the
 * attendee's calendar, METHOD:CANCEL withdraws it. It shares the feeds' UID, and its SEQUENCE rises
 * with each edit, so calendar apps replace the copy they hold instead of adding another.
 */
export function buildIcsInvitation(
  event: IcsEvent,
  { method, organizer, attendee, now }: {
    method: "REQUEST" | "CANCEL";
    organizer: { email: string; name: string };
    attendee: { email: string; name: string };
    now?: Date;
  },
): string {
  return toFile([
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lume Network//Event Invitations//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    ...eventLines(event, {
      now,
      cancelled: method === "CANCEL" || event.status === "cancelled",
      extra: [
        `SEQUENCE:${icsSequence(event.updatedAt)}`,
        `ORGANIZER;CN=${quoteParam(organizer.name)}:mailto:${organizer.email}`,
        // Already going: the RSVP happened in the app, so no reply is asked for.
        `ATTENDEE;CN=${quoteParam(attendee.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:${attendee.email}`,
      ],
    }),
    "END:VCALENDAR",
  ]);
}
