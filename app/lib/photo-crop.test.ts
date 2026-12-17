import { describe, expect, test } from "vitest";

import { initialCrop, layout, moveBy, photoSize, ZOOM_MAX, zoomTo } from "./photo-crop";

describe("photo-crop geometry", () => {
  const wide = { width: 1600, height: 800 };

  test("covers the frame on initial crop centered horizontally", () => {
    const crop = initialCrop(wide);
    expect(crop.zoom).toBe(1);
    expect(crop.fit).toBe(false);
    expect(crop.x).toBeCloseTo(-0.5, 5);
    expect(crop.y).toBeCloseTo(0, 5);
    expect(photoSize(wide, crop)).toEqual({ width: 2, height: 1 });
  });

  test("fits the entire photo centered inside the square when fit = true", () => {
    const fitted = layout(wide, { zoom: 1, x: 0, y: 0, fit: true });
    expect(fitted).toEqual({ x: 0, y: 0.25, width: 1, height: 0.5 });
  });

  test("zoomTo preserves frame center and clamps within ZOOM_MAX and boundaries", () => {
    const start = initialCrop(wide);
    const zoomed = zoomTo(wide, start, 10);
    expect(zoomed.zoom).toBe(ZOOM_MAX);
    const moved = moveBy(wide, zoomed, 100, -100);
    expect(moved.x).toBeLessThanOrEqual(0);
    expect(moved.y).toBeLessThanOrEqual(0);
    expect(moved.y).toBeGreaterThanOrEqual(1 - photoSize(wide, zoomed).height);
  });
});
