import { describe, expect, test } from "vitest";

import { zoomAround } from "./pan-zoom";

const limits = { min: 0.5, max: 2 };
const view = { x: 10, y: -20, k: 1 };
/** What's under a point on the screen, in the map's own coordinates. */
const under = (v: typeof view, point: { x: number; y: number }) => ({ x: (point.x - v.x) / v.k, y: (point.y - v.y) / v.k });

describe("zoomAround", () => {
  test("keeps what's under the pointer where it is", () => {
    const pointer = { x: 300, y: 120 };
    const zoomed = zoomAround(view, 1.5, pointer, limits);
    expect(zoomed.k).toBe(1.5);
    expect(under(zoomed, pointer).x).toBeCloseTo(under(view, pointer).x);
    expect(under(zoomed, pointer).y).toBeCloseTo(under(view, pointer).y);
  });

  test("stops at its limits", () => {
    expect(zoomAround(view, 100, { x: 0, y: 0 }, limits).k).toBe(2);
    expect(zoomAround(view, 0.01, { x: 0, y: 0 }, limits).k).toBe(0.5);
    expect(zoomAround({ ...view, k: 2 }, 1.1, { x: 50, y: 50 }, limits)).toEqual({ ...view, k: 2 });
  });
});
