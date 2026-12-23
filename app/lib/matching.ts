/**
 * Deterministic peer matching engine (MAT-1, zero LLM calls) over Lume's Adult-Development Survey.
 */

export type MatchMember = {
  id: string;
  displayName: string;
  firstName: string;
  avatarR2Key: string | null;
  shortBio: string | null;
  location: string | null;
  countryCode: string | null;
  practices: string[];
  lineages: string[];
  growingEdge: string;
  skillsOfferings: string[];
  areasSeeking: string[];
  organizationNames: string[];
};

export type MatchResult = {
  member: MatchMember;
  score: number;
  reasons: string[];
  matchedTags: string[];
};

const LINEAGE_SYNONYMS: Record<string, string[]> = {
  kegan: ["Constructive-Developmental / Kegan"],
  "subject-object": ["Constructive-Developmental / Kegan"],
  stages: ["Ego Development / Loevinger / Cook-Greuter / STAGES"],
  "cook-greuter": ["Ego Development / Loevinger / Cook-Greuter / STAGES"],
  loevinger: ["Ego Development / Loevinger / Cook-Greuter / STAGES"],
  torbert: ["Action Inquiry / Torbert"],
  "action inquiry": ["Action Inquiry / Torbert"],
  lectica: ["Lectica / Fischer"],
  fischer: ["Lectica / Fischer"],
  integral: ["Integral"],
  cynefin: ["Complexity / Cynefin"],
  complexity: ["Complexity / Cynefin"],
  sociocracy: ["Sociocracy", "Governance & sociocratic facilitation"],
  somatic: ["Somatic & embodied practice"],
  coaching: ["Developmental coaching", "Executive & leadership development", "1:1 coaching & mentoring"],
  facilitation: ["Group facilitation", "Salon & workshop hosting", "Governance & sociocratic facilitation"],
};

function allTags(member: MatchMember): string[] {
  return [
    ...member.practices,
    ...member.lineages,
    ...member.skillsOfferings,
    ...member.areasSeeking,
  ];
}

function normalizedTagSet(values: readonly string[]): Set<string> {
  return new Set(values.map((v) => v.trim().toLowerCase()).filter(Boolean));
}

const inSet = (values: readonly string[], set: Set<string>) => values.filter((value) => set.has(value.toLowerCase()));

/** How alike two sets are, from 0 for nothing in common to 1 for the same. */
function jaccard(a: Set<string>, b: Set<string>): number {
  const shared = [...a].filter((item) => b.has(item)).length;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

function tokenizeWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4),
  );
}

/** Scores each candidate but the viewer with `assess`, and ranks those that score, best first, then by name. */
function rank(
  candidates: readonly MatchMember[],
  viewerId: string | null,
  assess: (member: MatchMember) => Omit<MatchResult, "member">,
): MatchResult[] {
  return candidates
    .filter((member) => member.id !== viewerId)
    .map((member) => {
      const { score, reasons, matchedTags } = assess(member);
      return { member, score, reasons: [...new Set(reasons)], matchedTags: [...new Set(matchedTags)].slice(0, 6) };
    })
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score || a.member.displayName.localeCompare(b.member.displayName));
}

/** Ranks active peers sharing lineages, practices, growing-edge themes, or country. */
export function rankSimilarInquiries(
  candidates: readonly MatchMember[],
  viewer: MatchMember | null,
  limit = 8,
): MatchResult[] {
  if (!viewer) return [];
  const inquiry = (member: MatchMember) => [...member.lineages, ...member.practices, ...member.areasSeeking];
  const viewerTags = normalizedTagSet(inquiry(viewer));
  const viewerEdgeWords = tokenizeWords(viewer.growingEdge);

  return rank(candidates, viewer.id, (member) => {
    const shared = inSet(inquiry(member), viewerTags);
    const edgeOverlap = [...tokenizeWords(member.growingEdge)].filter((word) => viewerEdgeWords.has(word)).length;
    const sameCountry = Boolean(viewer.countryCode) && member.countryCode === viewer.countryCode;

    const reasons: string[] = [];
    if (shared.length > 0) reasons.push(`Shares ${shared.slice(0, 3).join(", ")}`);
    if (edgeOverlap > 0) reasons.push("Resonant growing-edge inquiry");
    if (sameCountry) reasons.push(`Same country (${member.countryCode})`);

    const likeness = jaccard(viewerTags, normalizedTagSet(inquiry(member)));
    return {
      score: Math.round(likeness * 1000) + edgeOverlap * 35 + (sameCountry ? 25 : 0),
      reasons,
      matchedTags: shared,
    };
  }).slice(0, limit);
}

/** Ranks active peers with complementary Skills & Offerings ↔ Areas Seeking or shared collaborations. */
export function rankComplementaryCollaborators(
  candidates: readonly MatchMember[],
  viewer: MatchMember | null,
  limit = 8,
): MatchResult[] {
  if (!viewer) return [];
  const viewerOffers = normalizedTagSet(viewer.skillsOfferings);
  const viewerSeeking = normalizedTagSet(viewer.areasSeeking);

  return rank(candidates, viewer.id, (member) => {
    const complementary = [...inSet(member.skillsOfferings, viewerSeeking), ...inSet(member.areasSeeking, viewerOffers)];
    const soughtByBoth = inSet(member.areasSeeking, viewerSeeking);
    const offeredByBoth = inSet(member.skillsOfferings, viewerOffers);

    const reasons: string[] = [];
    if (complementary.length > 0) reasons.push("Complementary skills ↔ seeking");
    if (soughtByBoth.length > 0) reasons.push(`Shared collaboration focus (${soughtByBoth.length})`);
    if (offeredByBoth.length > 0 && reasons.length === 0) reasons.push("Related practitioner skills");

    return {
      score: complementary.length * 180 + soughtByBoth.length * 110 + offeredByBoth.length * 25,
      reasons,
      matchedTags: [...complementary, ...soughtByBoth],
    };
  }).slice(0, limit);
}

/** Ranks active members matching a topic/lineage keyword query using domain synonyms. */
export function rankTopicMatches(
  candidates: readonly MatchMember[],
  rawQuery: string,
  viewerId: string | null = null,
): MatchResult[] {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];

  const synonyms = Object.entries(LINEAGE_SYNONYMS)
    .filter(([alias]) => q.includes(alias) || alias.includes(q))
    .flatMap(([, labels]) => labels);
  const named = normalizedTagSet([q, ...synonyms]);

  return rank(candidates, viewerId, (member) => {
    let score = 0;
    const matchedTags: string[] = [];
    const reasons: string[] = [];

    for (const tag of allTags(member)) {
      const lower = tag.toLowerCase();
      if (named.has(lower)) {
        score += 100;
        matchedTags.push(tag);
        reasons.push(`Listed tag: ${tag}`);
      } else if (lower.includes(q) || q.includes(lower)) {
        score += 60;
        matchedTags.push(tag);
      }
    }
    if ([member.shortBio ?? "", member.growingEdge].some((text) => text.toLowerCase().includes(q))) {
      score += 40;
      reasons.push("Mentioned in bio or growing edge");
    }
    if (member.organizationNames.some((org) => org.toLowerCase().includes(q))) {
      score += 30;
      reasons.push("Organization match");
    }
    return { score, reasons: [...new Set(reasons)].slice(0, 3), matchedTags };
  });
}
