import { expect, test } from "vitest";

import { timeZoneField } from "./person-fields";

test("a time zone goes by its name, not by an abbreviation that could mean somewhere else", () => {
  const accepts = (zone: string) => timeZoneField("Select your time zone.").safeParse(zone).success;
  for (const zone of ["America/Toronto", "US/Eastern", "Portugal", "UTC"]) expect(accepts(zone), zone).toBe(true);
  for (const zone of ["BST", "bst", "EST", "-05:00", "Mars/Base", ""]) expect(accepts(zone), zone).toBe(false);
});
