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
    expect(hits.map((h) => h.reasons)).toEqual([
      [
        "Shares Constructive-Developmental / Kegan, Developmental coaching, Practice & inquiry pods",
        "Resonant growing-edge inquiry",
        "Same country (US)",
      ],
      ["Shares Practice & inquiry pods"],
    ]);
    expect(rankSimilarInquiries([PEER_SIMILAR], null)).toEqual([]);
  });

  test("ranks complementary collaborators via offerings <-> seeking overlap", () => {
    const hits = rankComplementaryCollaborators([VIEWER, PEER_SIMILAR, PEER_COMPLEMENT], VIEWER);
    expect(hits.map((h) => [h.member.id, ...h.reasons])).toEqual([
      ["p2", "Complementary skills ↔ seeking", "Shared collaboration focus (1)"],
      ["p1", "Shared collaboration focus (1)"],
    ]);

    // Offering the same thing is a reason only when there's no better one.
    const sameSkills = { ...PEER_SIMILAR, skillsOfferings: ["Research collaboration"], areasSeeking: [] };
    expect(rankComplementaryCollaborators([sameSkills], VIEWER)[0]?.reasons).toEqual(["Related practitioner skills"]);
  });

  test("expands adult-development topic synonyms", () => {
    const hits = rankTopicMatches([VIEWER, PEER_SIMILAR, PEER_COMPLEMENT], "action inquiry");
    expect(hits[0]?.member.id).toBe("p1");
  });

  test("finds a topic in a bio, a growing edge or an organization, and needs two letters", () => {
    const find = (query: string) => rankTopicMatches([PEER_SIMILAR, PEER_COMPLEMENT], query).map((h) => [h.member.id, ...h.reasons]);
    expect(find("scholar")).toEqual([["p1", "Mentioned in bio or growing edge"]]);
    expect(find("circles")).toEqual([["p2", "Mentioned in bio or growing edge"]]);
    expect(find("collective")).toEqual([["p1", "Organization match"]]);
    expect(find("c")).toEqual([]);
  });
});
