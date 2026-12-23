/** Expands shorthand place queries (e.g., "GTA", "Bay Area", "DACH") into matching place tokens. */
import { foldText } from "~/lib/fold-text";

const ALIAS_GROUPS: Record<string, string[]> = {
  gta: [
    "gta",
    "greater toronto",
    "toronto",
    "mississauga",
    "brampton",
    "markham",
    "vaughan",
    "oakville",
    "peel",
  ],
  "metro vancouver": ["metro vancouver", "vancouver", "burnaby", "surrey", "richmond", "victoria"],
  "bay area": [
    "bay area",
    "san francisco",
    "oakland",
    "berkeley",
    "palo alto",
    "san jose",
    "marin",
  ],
  nyc: ["nyc", "new york", "brooklyn", "manhattan", "queens"],
  "greater boston": ["greater boston", "boston", "cambridge", "somerville"],
  "greater london": ["greater london", "london", "uk", "england"],
  benelux: ["benelux", "amsterdam", "rotterdam", "brussels", "antwerp", "netherlands", "belgium"],
  dach: ["dach", "berlin", "munich", "zurich", "basel", "vienna", "germany", "switzerland", "austria"],
  anz: ["anz", "sydney", "melbourne", "wellington", "auckland", "australia", "new zealand"],
};

export function expandRegionQuery(query: string): string[] {
  const q = foldText(query);
  if (!q) return [];
  const out = new Set<string>([q]);
  for (const [key, terms] of Object.entries(ALIAS_GROUPS)) {
    const keyNorm = foldText(key);
    const hit =
      q === keyNorm ||
      q.includes(keyNorm) ||
      keyNorm.includes(q) ||
      terms.some((t) => t === q || t.includes(q) || q.includes(t));
    if (hit) {
      out.add(keyNorm);
      for (const term of terms) out.add(foldText(term));
    }
  }
  return [...out].filter(Boolean);
}

export function placeTextMatches(haystack: string, query: string): boolean {
  const hay = foldText(haystack);
  if (!hay) return false;
  const tokens = expandRegionQuery(query);
  if (tokens.length === 0) return true;
  return tokens.some((t) => t.length >= 2 && hay.includes(t));
}
