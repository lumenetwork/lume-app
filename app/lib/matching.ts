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

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  for (const item of a) {
    if (b.has(item)) shared++;
  }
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

/** Ranks active peers sharing lineages, practices, growing-edge themes, or country. */
export function rankSimilarInquiries(
  candidates: readonly MatchMember[],
  viewer: MatchMember | null,
  limit = 8,
): MatchResult[] {
  if (!viewer) return [];
  const viewerTags = normalizedTagSet([...viewer.practices, ...viewer.lineages, ...viewer.areasSeeking]);
  const viewerEdgeWords = tokenizeWords(viewer.growingEdge);
  const results: MatchResult[] = [];

  for (const member of candidates) {
    if (member.id === viewer.id) continue;
    const candidateTags = normalizedTagSet([
      ...member.practices,
      ...member.lineages,
      ...member.areasSeeking,
    ]);
    const sim = jaccard(viewerTags, candidateTags);
    const sharedLabels = [...member.lineages, ...member.practices, ...member.areasSeeking].filter(
      (tag) => viewerTags.has(tag.toLowerCase()),
    );

    const candidateEdgeWords = tokenizeWords(member.growingEdge);
    let edgeOverlap = 0;
    for (const w of candidateEdgeWords) {
      if (viewerEdgeWords.has(w)) edgeOverlap++;
    }

    let score = Math.round(sim * 1000) + edgeOverlap * 35;
    if (viewer.countryCode && member.countryCode === viewer.countryCode) score += 25;
    if (score <= 0) continue;

    const reasons: string[] = [];
    if (sharedLabels.length > 0) {
      reasons.push(`Shares ${sharedLabels.slice(0, 3).join(", ")}`);
    }
    if (edgeOverlap > 0) reasons.push("Resonant growing-edge inquiry");
    if (viewer.countryCode && member.countryCode === viewer.countryCode) {
      reasons.push(`Same country (${member.countryCode})`);
    }

    results.push({
      member,
      score,
      reasons,
      matchedTags: Array.from(new Set(sharedLabels)).slice(0, 6),
    });
  }

  results.sort((a, b) => b.score - a.score || a.member.displayName.localeCompare(b.member.displayName));
  return results.slice(0, limit);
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
  const results: MatchResult[] = [];

  for (const member of candidates) {
    if (member.id === viewer.id) continue;
    const theirOffers = normalizedTagSet(member.skillsOfferings);
    const theirSeeking = normalizedTagSet(member.areasSeeking);

    const matchedTags: string[] = [];
    let offerSeekingHits = 0;
    for (const offer of member.skillsOfferings) {
      if (viewerSeeking.has(offer.toLowerCase())) {
        offerSeekingHits++;
        matchedTags.push(offer);
      }
    }
    for (const seek of member.areasSeeking) {
      if (viewerOffers.has(seek.toLowerCase())) {
        offerSeekingHits++;
        matchedTags.push(seek);
      }
    }

    let mutualCollabHits = 0;
    for (const area of member.areasSeeking) {
      if (viewerSeeking.has(area.toLowerCase())) {
        mutualCollabHits++;
        matchedTags.push(area);
      }
    }

    let mutualOfferSynergy = 0;
    for (const offer of member.skillsOfferings) {
      if (viewerOffers.has(offer.toLowerCase())) mutualOfferSynergy++;
    }

    const score = offerSeekingHits * 180 + mutualCollabHits * 110 + mutualOfferSynergy * 25;
    if (score <= 0) continue;

    const reasons: string[] = [];
    if (offerSeekingHits > 0) reasons.push("Complementary skills ↔ seeking");
    if (mutualCollabHits > 0) {
      reasons.push(`Shared collaboration focus (${mutualCollabHits})`);
    }
    if (mutualOfferSynergy > 0 && reasons.length === 0) reasons.push("Related practitioner skills");

    results.push({
      member,
      score,
      reasons,
      matchedTags: Array.from(new Set(matchedTags)).slice(0, 6),
    });
  }

  results.sort((a, b) => b.score - a.score || a.member.displayName.localeCompare(b.member.displayName));
  return results.slice(0, limit);
}

/** Ranks active members matching a topic/lineage keyword query using domain synonyms. */
export function rankTopicMatches(
  candidates: readonly MatchMember[],
  rawQuery: string,
  viewerId: string | null = null,
): MatchResult[] {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];

  const expanded = new Set<string>([q]);
  for (const [alias, labels] of Object.entries(LINEAGE_SYNONYMS)) {
    if (q.includes(alias) || alias.includes(q)) {
      for (const label of labels) expanded.add(label.toLowerCase());
    }
  }

  const results: MatchResult[] = [];
  for (const member of candidates) {
    if (viewerId && member.id === viewerId) continue;
    let score = 0;
    const matchedTags: string[] = [];
    const reasons: string[] = [];

    for (const tag of allTags(member)) {
      const lower = tag.toLowerCase();
      if (lower === q || expanded.has(lower)) {
        score += 100;
        matchedTags.push(tag);
        reasons.push(`Listed tag: ${tag}`);
      } else if (lower.includes(q) || q.includes(lower)) {
        score += 60;
        matchedTags.push(tag);
      }
    }

    if ((member.shortBio ?? "").toLowerCase().includes(q) || member.growingEdge.toLowerCase().includes(q)) {
      score += 40;
      reasons.push("Mentioned in bio or growing edge");
    }

    if (member.organizationNames.some((org) => org.toLowerCase().includes(q))) {
      score += 30;
      reasons.push("Organization match");
    }

    if (score <= 0) continue;
    results.push({
      member,
      score,
      reasons: Array.from(new Set(reasons)).slice(0, 3),
      matchedTags: Array.from(new Set(matchedTags)).slice(0, 6),
    });
  }

  results.sort((a, b) => b.score - a.score || a.member.displayName.localeCompare(b.member.displayName));
  return results;
}
