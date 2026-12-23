import { describe, expect, test } from "vitest";

import { curvedPath, edgeEndpoints, wheelZoomFactor } from "./network-map-geometry";

describe("drawing the Network Map", () => {
  test("a line stops just short of the circles it joins", () => {
    expect(edgeEndpoints(0, 0, 20, 100, 0, 16)).toEqual({ x1: 24, y1: 0, x2: 80, y2: 0 });
  });

  test("which way a line curves, and how far, comes from who it joins", () => {
    expect(curvedPath(0, 0, 100, 0, "a:b")).toBe("M 0 0 Q 50 -18 100 0");
    expect(curvedPath(0, 0, 100, 0, "a:c")).toBe("M 0 0 Q 50 20 100 0");
  });

  test("scrolling up zooms in and down zooms out, by little", () => {
    for (const delta of [5, 100]) {
      expect(wheelZoomFactor(-delta)).toBeGreaterThan(1);
      expect(wheelZoomFactor(delta)).toBeLessThan(1);
      expect(Math.abs(wheelZoomFactor(delta) - 1)).toBeLessThan(0.05);
    }
  });
});
