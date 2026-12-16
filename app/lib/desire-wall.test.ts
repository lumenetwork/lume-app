import { describe, expect, test } from "vitest";

import {
  clampPosition,
  curvedArrowPath,
  defaultPosition,
  NOTE_HEIGHT,
  NOTE_WIDTH,
  parseDesireIdList,
  parseDesireWallForm,
  stickyScale,
  validateDesireLink,
  WALL_HEIGHT,
  WALL_WIDTH,
} from "./desire-wall";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

describe("stickyScale", () => {
  test("is 1 with no votes and grows with each +1", () => {
    expect(stickyScale(0)).toBe(1);
    expect(stickyScale(1)).toBeCloseTo(1.2);
    expect(stickyScale(3)).toBeCloseTo(1.4);
    expect(stickyScale(1)).toBeLessThan(stickyScale(2));
  });

  test("caps at 1.8 and treats bad counts as zero", () => {
    expect(stickyScale(10_000)).toBe(1.8);
    expect(stickyScale(-5)).toBe(1);
    expect(stickyScale(Number.NaN)).toBe(1);
  });
});

describe("clampPosition", () => {
  test("keeps the whole note on the wall", () => {
    expect(clampPosition(-50, -10)).toEqual({ x: 0, y: 0 });
    expect(clampPosition(99_999, 99_999)).toEqual({ x: WALL_WIDTH - NOTE_WIDTH, y: WALL_HEIGHT - NOTE_HEIGHT });
    expect(clampPosition(120.4, 300.6)).toEqual({ x: 120, y: 301 });
  });

  test("treats non-finite input as the origin", () => {
    expect(clampPosition(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ x: 0, y: 0 });
  });
});

describe("defaultPosition", () => {
  test("starts at the centre and spreads later notes apart", () => {
    const first = defaultPosition(0);
    expect(first).toEqual({ x: WALL_WIDTH / 2 - NOTE_WIDTH / 2, y: WALL_HEIGHT / 2 - NOTE_HEIGHT / 2 });
    const spots = new Set(Array.from({ length: 30 }, (_, i) => JSON.stringify(defaultPosition(i))));
    expect(spots.size).toBe(30);
  });
});

describe("validateDesireLink", () => {
  test("rejects self-loops", () => {
    expect(validateDesireLink(A, A, [])).toEqual({ ok: false, error: "A note can't link to itself." });
  });

  test("rejects a duplicate in either direction", () => {
    const existing = [{ fromDesireId: A, toDesireId: B }];
    expect(validateDesireLink(A, B, existing).ok).toBe(false);
    expect(validateDesireLink(B, A, existing).ok).toBe(false);
    expect(validateDesireLink(A, C, existing)).toEqual({ ok: true });
  });
});

describe("curvedArrowPath", () => {
  test("draws a quadratic curve between the two points", () => {
    expect(curvedArrowPath({ x: 0, y: 0 }, { x: 100, y: 0 })).toBe("M 0 0 Q 50 18 100 0");
  });
});

describe("parseDesireIdList", () => {
  test("keeps valid unique ids only", () => {
    expect(parseDesireIdList(`${A}, ${B},nope,${A.toUpperCase()}`)).toEqual([A, B]);
    expect(parseDesireIdList(null)).toEqual([]);
  });
});

describe("parseDesireWallForm", () => {
  test("parses a new note with defaults for unknown category and colour", () => {
    const parsed = parseDesireWallForm(form({ intent: "create", title: "  A reading   circle ", body: "Kegan\r\nand more", category: "x", color: "teal" }));
    expect(parsed).toEqual({
      ok: true,
      value: { intent: "create", title: "A reading circle", body: "Kegan\nand more", category: "general", color: "yellow", posX: null, posY: null },
    });
  });

  test("requires a title and bounds its length", () => {
    expect(parseDesireWallForm(form({ intent: "create", title: " " })).ok).toBe(false);
    expect(parseDesireWallForm(form({ intent: "create", title: "x".repeat(121) })).ok).toBe(false);
  });

  test("clamps moves onto the wall", () => {
    expect(parseDesireWallForm(form({ intent: "move", desireId: A, posX: "-30", posY: "99999" }))).toEqual({
      ok: true,
      value: { intent: "move", desireId: A, posX: 0, posY: WALL_HEIGHT - NOTE_HEIGHT },
    });
    expect(parseDesireWallForm(form({ intent: "move", desireId: A, posX: "abc", posY: "1" })).ok).toBe(false);
  });

  test("rejects bad ids, self-links and unknown intents", () => {
    expect(parseDesireWallForm(form({ intent: "vote", desireId: "1" })).ok).toBe(false);
    expect(parseDesireWallForm(form({ intent: "link", fromDesireId: A, toDesireId: A })).ok).toBe(false);
    expect(parseDesireWallForm(form({ intent: "link", fromDesireId: A, toDesireId: B })).ok).toBe(true);
    expect(parseDesireWallForm(form({ intent: "drop_table" })).ok).toBe(false);
  });

  test("sets a +1 on or off explicitly, so a repeated post changes nothing", () => {
    expect(parseDesireWallForm(form({ intent: "vote", desireId: A, vote: "on" }))).toEqual({ ok: true, value: { intent: "vote", desireId: A, on: true } });
    expect(parseDesireWallForm(form({ intent: "vote", desireId: A, vote: "off" }))).toEqual({ ok: true, value: { intent: "vote", desireId: A, on: false } });
  });

  test("requires comment text", () => {
    expect(parseDesireWallForm(form({ intent: "comment", desireId: A, body: "  " })).ok).toBe(false);
    expect(parseDesireWallForm(form({ intent: "comment", desireId: A, body: "Count me in" }))).toEqual({
      ok: true,
      value: { intent: "comment", desireId: A, body: "Count me in" },
    });
  });
});
