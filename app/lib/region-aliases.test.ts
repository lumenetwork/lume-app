import { describe, expect, test } from "vitest";

import { expandRegionQuery, matchesPlace, placeTextMatches } from "./region-aliases";

describe("matchesPlace", () => {
  const oakland = { location: "Oakland, California", countryCode: "US" };
  const leeds = { location: "Leeds", countryCode: "GB" };
  const vienna = { location: "Vienna", countryCode: "AT" };
  const milwaukee = { location: "Milwaukee, Wisconsin", countryCode: "US" };
  const found = (query: string) => [oakland, leeds, vienna, milwaukee].filter((place) => matchesPlace(place, query));

  test("finds someone by their country's name or its two-letter code", () => {
    expect(found("Austria")).toEqual([vienna]);
    expect(found("united k")).toEqual([leeds]);
    expect(found("US")).toEqual([oakland, milwaukee]);
    expect(found("gb")).toEqual([leeds]);
    expect(found("UK")).toEqual([leeds]);
  });
});

describe("region aliases", () => {
  test("a region's name finds the places in it, and a place its neighbours", () => {
    expect(expandRegionQuery("Bay Area")).toContain("oakland");
    expect(placeTextMatches("Cambridge, MA", "greater boston")).toBe(true);
    expect(placeTextMatches("Zurich, Switzerland", "DACH")).toBe(true);
    expect(placeTextMatches("Mississauga, Ontario", "Toronto")).toBe(true);
    expect(placeTextMatches("Wellington, NZ", "bay area")).toBe(false);
  });

  test("finds a region while its name is still being typed", () => {
    expect(placeTextMatches("Oakland, California", "bay")).toBe(true);
    expect(placeTextMatches("Rotterdam", "bene")).toBe(true);
  });

  test("matches any part of a place's own name", () => {
    expect(placeTextMatches("São Paulo, Brazil", "paulo")).toBe(true);
    expect(placeTextMatches("Milwaukee, Wisconsin", "wauk")).toBe(true);
    expect(placeTextMatches("", "paulo")).toBe(false);
    expect(placeTextMatches("São Paulo", "")).toBe(true);
  });

  test("searches in any script, rather than finding everyone", () => {
    // Two characters are a whole name here, and aren't set apart by spaces.
    expect(placeTextMatches("東京都", "東京")).toBe(true);
    expect(placeTextMatches("Leeds", "京都")).toBe(false);
    expect(placeTextMatches("Київ, Україна", "київ")).toBe(true);
    // Two letters of a word that is spaced are still too few.
    expect(placeTextMatches("Київ, Україна", "ра")).toBe(false);
  });

  test("a region's short names match only as whole words", () => {
    // "uk" is in Milwaukee and Ukraine, and "anz" in Tanzania.
    expect(placeTextMatches("Milwaukee, Wisconsin", "London")).toBe(false);
    expect(placeTextMatches("London, England", "Ukraine")).toBe(false);
    expect(placeTextMatches("Dar es Salaam, Tanzania", "Sydney")).toBe(false);
    expect(placeTextMatches("Sydney, Australia", "Tanzania")).toBe(false);
  });

  test("a letter or two doesn't expand to every region", () => {
    expect(expandRegionQuery("in")).toEqual(["in"]);
    expect(expandRegionQuery("uk")).toContain("london");
  });
});
