import { expect, test } from "vitest";

import { arrivedLabel } from "./recent-arrivals";

const now = new Date("2026-12-21T15:00:00Z");

test("counts calendar days in the viewer's zone, not 24-hour spans", () => {
  const lateLastNight = new Date("2026-12-21T04:00:00Z");
  expect(arrivedLabel(lateLastNight, now, "UTC")).toBe("Today");
  expect(arrivedLabel(lateLastNight, now, "America/Toronto")).toBe("Yesterday");
});

test("drops the date after two weeks", () => {
  expect(arrivedLabel(new Date("2026-12-07T15:00:00Z"), now, "UTC")).toBe("14 days ago");
  expect(arrivedLabel(new Date("2026-12-06T15:00:00Z"), now, "UTC")).toBeNull();
});
