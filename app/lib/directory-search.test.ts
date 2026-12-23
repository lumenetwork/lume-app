import { describe, expect, test } from "vitest";

import type { DirectoryMemberCard, DirectoryOrganizationCard } from "./directory.server";
import { memberMatches, organizationMatches } from "./directory-search";

const member = {
  displayName: "Ada Rivera",
  shortBio: null,
  growingEdge: "Holding polarity",
  allTags: ["Integral"],
  organizationNames: ["Torbert Collective"],
  location: "Calgary",
  countryCode: "CA",
} as unknown as DirectoryMemberCard;

const organization = {
  name: "Torbert Collective",
  description: "Action inquiry in practice",
  members: [{ displayName: "Ada Rivera" }],
} as unknown as DirectoryOrganizationCard;

describe("searching the Directory", () => {
  test.each(["", " ada ", "RIV", "polarity", "integral", "torbert", "calg", "Canada"])("finds a member by %o", (query) => {
    expect(memberMatches(member, query)).toBe(true);
  });

  test("leaves out members the search says nothing about", () => {
    expect(memberMatches(member, "Oslo")).toBe(false);
  });

  test("finds an organization by its name, description or members", () => {
    for (const query of ["", "collective", "Inquiry", "ada"]) expect(organizationMatches(organization, query)).toBe(true);
    expect(organizationMatches(organization, "calgary")).toBe(false);
  });
});
