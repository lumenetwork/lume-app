import { describe, expect, test } from "vitest";

import { buildIcsCalendar, escapeIcsText, foldIcsLine, toIcsUtc } from "./ics";

describe("escapeIcsText", () => {
  test("escapes backslashes, semicolons, commas and every kind of line break", () => {
    expect(escapeIcsText("a\\b;c,d\ne\r\nf\rg")).toBe("a\\\\b\\;c\\,d\\ne\\nf\\ng");
  });
});

describe("toIcsUtc", () => {
  test("writes an instant in UTC basic format", () => {
    expect(toIcsUtc(new Date("2027-03-17T16:05:09Z"))).toBe("20270317T160509Z");
  });
});

describe("foldIcsLine", () => {
  test("leaves short lines alone", () => {
    expect(foldIcsLine("SUMMARY:Salon")).toBe("SUMMARY:Salon");
  });

  test("folds at 75 octets with a leading space on each continuation", () => {
    const folded = foldIcsLine(`DESCRIPTION:${"x".repeat(200)}`);
    const lines = folded.split("\r\n");
    expect(lines[0]).toHaveLength(75);
    for (const line of lines.slice(1)) {
      expect(line.startsWith(" ")).toBe(true);
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(lines.map((l, i) => (i ? l.slice(1) : l)).join("")).toBe(`DESCRIPTION:${"x".repeat(200)}`);
  });

  test("never splits a multi-byte character", () => {
    const folded = foldIcsLine(`SUMMARY:${"é".repeat(60)}`);
    for (const line of folded.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
      expect(line).not.toContain("�");
    }
  });
});

describe("buildIcsCalendar", () => {
  const base = {
    uid: "abc",
    title: "Salon: Kegan, Wilber & more",
    description: "Line one\nLine two",
    startsAt: new Date("2027-03-17T16:00:00Z"),
    durationMinutes: 90,
    location: "Online",
    url: "https://lumenetwork.org/events/abc",
    status: "scheduled" as const,
    updatedAt: new Date("2027-03-01T00:00:00Z"),
  };

  test("writes a VEVENT with UTC start and end and CRLF line endings", () => {
    const ics = buildIcsCalendar([base], { name: "Lume", now: new Date("2027-03-02T00:00:00Z") });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("UID:event-abc@lumenetwork.org\r\n");
    expect(ics).toContain("DTSTART:20270317T160000Z\r\n");
    expect(ics).toContain("DTEND:20270317T173000Z\r\n");
    expect(ics).toContain("SUMMARY:Salon: Kegan\\, Wilber & more\r\n");
    expect(ics).toContain("DESCRIPTION:Line one\\nLine two\r\n");
    expect(ics).toContain("STATUS:CONFIRMED");
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/\n/);
  });

  test("marks cancelled events so subscribed calendars drop them", () => {
    const ics = buildIcsCalendar([{ ...base, status: "cancelled" }], { name: "Lume" });
    expect(ics).toContain("STATUS:CANCELLED");
    expect(ics).toContain("SUMMARY:Cancelled: Salon");
  });
});
