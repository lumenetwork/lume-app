import { describe, expect, test } from "vitest";

import { expandRegionQuery, placeTextMatches } from "./region-aliases";

describe("region aliases", () => {
  test("expands shorthand metropolitan and regional queries", () => {
    expect(expandRegionQuery("Bay Area")).toContain("oakland");
    expect(placeTextMatches("Cambridge, MA", "greater boston")).toBe(true);
    expect(placeTextMatches("Zurich, Switzerland", "DACH")).toBe(true);
    expect(placeTextMatches("Wellington, NZ", "bay area")).toBe(false);
  });
});
