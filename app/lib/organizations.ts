/** Organizations members list on their profiles, and searching them by name. */

export type OrgOption = {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  logoR2Key: string | null;
  description: string;
};

export function slugifyOrganizationName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || "organization";
}

function normalizeOrgQuery(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) matrix[i]![0] = i;
  for (let j = 0; j < cols; j++) matrix[0]![j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i]![j] = Math.min(
        matrix[i - 1]![j]! + 1,
        matrix[i]![j - 1]! + 1,
        matrix[i - 1]![j - 1]! + cost,
      );
    }
  }
  return matrix[a.length]![b.length]!;
}

/** How well an organization's name matches a search, higher for better; -1 when it doesn't. */
function scoreOrgMatch(query: string, name: string): number {
  const q = normalizeOrgQuery(query);
  const n = normalizeOrgQuery(name);
  if (!q) return 0;
  if (n === q) return 1000;
  if (n.startsWith(q)) return 900 - Math.min(n.length - q.length, 50);
  if (n.includes(q)) return 700 - Math.min(n.indexOf(q), 50);

  const qTokens = q.split(" ").filter(Boolean);
  const nTokens = n.split(" ").filter(Boolean);
  let tokenHits = 0;
  for (const qt of qTokens) {
    if (nTokens.some((nt) => nt.startsWith(qt) || qt.startsWith(nt) || levenshtein(qt, nt) <= 1)) {
      tokenHits += 1;
    }
  }
  if (tokenHits) return 400 + tokenHits * 80;

  const dist = levenshtein(q, n);
  const maxLen = Math.max(q.length, n.length);
  if (maxLen && dist / maxLen <= 0.35) return 300 - dist * 10;
  if (maxLen && dist <= 3) return 200 - dist * 20;
  return -1;
}

export function searchOrganizations<T extends Pick<OrgOption, "name">>(
  orgs: readonly T[],
  query: string,
  limit = 8,
): T[] {
  const q = normalizeOrgQuery(query);
  if (!q) return orgs.slice(0, limit);
  return orgs
    .map((org) => ({ org, score: scoreOrgMatch(q, org.name) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score || a.org.name.localeCompare(b.org.name))
    .slice(0, limit)
    .map((entry) => entry.org);
}
