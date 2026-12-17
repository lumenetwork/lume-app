import { describe, expect, test } from "vitest";

import {
  rankComplementaryCollaborators,
  rankSimilarInquiries,
  rankTopicMatches,
  type MatchMember,
} from "./matching";

const VIEWER: MatchMember = {
  id: "v",
  displayName: "Viewer",
  firstName: "Viewer",
  avatarR2Key: null,
  shortBio: "Adult-development practitioner",
  location: "Boston",
  countryCode: "US",
  practices: ["Developmental coaching"],
  lineages: ["Constructive-Developmental / Kegan"],
  growingEdge: "Holding polarity between autonomy and governance",
  skillsOfferings: ["Research collaboration", "Salon & workshop hosting"],
  areasSeeking: ["Practice & inquiry pods", "Coaching mentorship"],
  organizationNames: [],
};

const PEER_SIMILAR: MatchMember = {
  id: "p1",
  displayName: "Alice",
  firstName: "Alice",
  avatarR2Key: null,
  shortBio: "Action inquiry scholar",
  location: "New York",
  countryCode: "US",
  practices: ["Developmental coaching"],
  lineages: ["Constructive-Developmental / Kegan", "Action Inquiry / Torbert"],
  growingEdge: "Researching governance and collaborative inquiry",
  skillsOfferings: [],
  areasSeeking: ["Practice & inquiry pods"],
  organizationNames: ["Torbert Collective"],
};

const PEER_COMPLEMENT: MatchMember = {
  id: "p2",
  displayName: "Bob",
  firstName: "Bob",
  avatarR2Key: null,
  shortBio: "Sociocratic facilitator",
  location: "London",
  countryCode: "GB",
  practices: ["Group facilitation"],
  lineages: ["Sociocracy"],
  growingEdge: "Designing circles",
  skillsOfferings: ["Practice & inquiry pods"],
  areasSeeking: ["Research collaboration", "Practice & inquiry pods"],
  organizationNames: [],
};

describe("deterministic matching (MAT-1)", () => {
  test("ranks peers with similar inquiries and excludes viewer", () => {
    const hits = rankSimilarInquiries([VIEWER, PEER_COMPLEMENT, PEER_SIMILAR], VIEWER);
    expect(hits.map((h) => h.member.id)).toEqual(["p1", "p2"]);
    expect(hits[0]?.matchedTags).toContain("Developmental coaching");
  });

  test("ranks complementary collaborators via offerings <-> seeking overlap", () => {
    const hits = rankComplementaryCollaborators([VIEWER, PEER_SIMILAR, PEER_COMPLEMENT], VIEWER);
    expect(hits[0]?.member.id).toBe("p2");
    expect(hits[0]?.reasons).toContain("Complementary skills ↔ seeking");
  });

  test("expands adult-development topic synonyms", () => {
    const hits = rankTopicMatches([VIEWER, PEER_SIMILAR, PEER_COMPLEMENT], "action inquiry");
    expect(hits[0]?.member.id).toBe("p1");
  });
});
