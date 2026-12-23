import { describe, expect, test } from "vitest";

import { searchOrganizations } from "./organizations";

describe("searchOrganizations", () => {
  test("ranks exact, prefix, and fuzzy organization matches", () => {
    const orgs = [
      { id: "1", name: "Center for Leadership Maturity" },
      { id: "2", name: "Lume Research Collective" },
      { id: "3", name: "Lectica" },
    ];
    expect(searchOrganizations(orgs, "lect").map((o) => o.name)).toEqual([
      "Lectica",
      "Lume Research Collective",
    ]);
    expect(searchOrganizations(orgs, "lume").map((o) => o.name)).toEqual([
      "Lume Research Collective",
    ]);
  });
});
