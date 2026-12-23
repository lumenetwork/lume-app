import { describe, expect, test } from "vitest";

import { buildTimeZoneOptions, resolveTimeZone, searchTimeZones } from "./time-zone-search";
import { currentZoneName, timeZoneNames } from "./zoned-time";

// January, so northern zones are on standard time.
const options = buildTimeZoneOptions(timeZoneNames(), new Date("2027-01-15T12:00:00Z"));
const zones = (query: string) => searchTimeZones(options, query).map((option) => option.zone);

describe("searchTimeZones", () => {
  test("finds a zone by its city, typed with spaces", () => {
    expect(zones("new york")[0]).toBe("America/New_York");
    expect(zones("toro")[0]).toBe("America/Toronto");
  });

  test("lists main cities before sub-zones that match as well", () => {
    const found = zones("new");
    expect(found.indexOf("America/New_York")).toBeLessThan(found.indexOf("America/North_Dakota/New_Salem"));
  });

  test("offers current names for zones browsers list by old ones", () => {
    expect(zones("kolkata")[0]).toBe("Asia/Kolkata");
    expect(zones("kyiv")[0]).toBe("Europe/Kyiv");
    expect(zones("calcutta")).toEqual([]);
    expect(currentZoneName("Asia/Calcutta")).toBe("Asia/Kolkata");
  });

  test("finds zones by their plain-English names, before region or partial matches", () => {
    expect(zones("pacific").slice(0, 3)).toEqual(["America/Los_Angeles", "America/Tijuana", "America/Vancouver"]);
    const eastern = zones("eastern");
    expect(eastern).toEqual(expect.arrayContaining(["America/New_York", "America/Toronto"]));
    expect(eastern.indexOf("America/Toronto")).toBeLessThan(eastern.indexOf("Australia/Sydney"));
    // Sri Lanka shares India Standard Time.
    const india = zones("india");
    expect(india.slice(0, 2)).toEqual(["Asia/Colombo", "Asia/Kolkata"]);
    expect(india.indexOf("Asia/Kolkata")).toBeLessThan(india.indexOf("America/Indiana/Indianapolis"));
    expect(zones("united kingdom")[0]).toBe("Europe/London");
    expect(searchTimeZones(options, "toronto")[0]!.name).toBe("Eastern Time");
  });

  test("reads nested zones as city then country", () => {
    const [buenosAires] = searchTimeZones(options, "buenos aires");
    expect(buenosAires).toMatchObject({
      zone: "America/Argentina/Buenos_Aires",
      city: "Buenos Aires, Argentina",
      region: "America",
      offset: "UTC−03:00",
    });
  });

  test("matches abbreviations and offsets", () => {
    expect(zones("pst")).toContain("America/Los_Angeles");
    expect(zones("+5:30")).toContain("Asia/Kolkata");
    expect(zones("utc-5")).toContain("America/Toronto");
    expect(zones("utc")[0]).toBe("UTC");
  });

  test("ignores accents and case", () => {
    expect(zones("SÃO PAULO")[0]).toBe("America/Sao_Paulo");
  });
});

describe("resolveTimeZone", () => {
  test("turns a zone name in any case, or an unambiguous city, into the zone", () => {
    expect(resolveTimeZone(options, "toronto")).toBe("America/Toronto");
    expect(resolveTimeZone(options, "europe/london")).toBe("Europe/London");
    expect(resolveTimeZone(options, "nowhere")).toBeNull();
    expect(resolveTimeZone(options, "")).toBeNull();
  });
});
