/**
 * Serializes events as an iCalendar (RFC 5545) feed for calendar apps to subscribe to (CAL-6).
 * Times are written in UTC, text is escaped, and long lines are folded at 75 octets.
 */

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

export function buildIcsCalendar(
  events: readonly IcsEvent[],
  options: { name: string; now?: Date; domain?: string },
): string {
  const stamp = toIcsUtc(options.now ?? new Date());
  const domain = options.domain ?? "lumenetwork.org";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lume Network//Members Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(options.name)}`,
    "X-PUBLISHED-TTL:PT1H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  ];

  for (const event of events) {
    const end = new Date(event.startsAt.getTime() + event.durationMinutes * 60_000);
    lines.push(
      "BEGIN:VEVENT",
      `UID:event-${event.uid}@${domain}`,
      `DTSTAMP:${stamp}`,
      `LAST-MODIFIED:${toIcsUtc(event.updatedAt)}`,
      `DTSTART:${toIcsUtc(event.startsAt)}`,
      `DTEND:${toIcsUtc(end)}`,
      `SUMMARY:${escapeIcsText(event.status === "cancelled" ? `Cancelled: ${event.title}` : event.title)}`,
      `DESCRIPTION:${escapeIcsText(event.description)}`,
      `LOCATION:${escapeIcsText(event.location)}`,
      `URL:${event.url}`,
      `STATUS:${event.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
}
