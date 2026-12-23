/** Expands shorthand place queries (e.g., "GTA", "Bay Area", "DACH") into matching place tokens. */
import { countryName } from "~/content/countries";
import { foldText } from "~/lib/fold-text";

/** Regions by the names people use for them and the places in them, folded as `foldText` leaves text. */
const REGIONS = [
  ["gta", "greater toronto", "toronto", "mississauga", "brampton", "markham", "vaughan", "oakville", "peel"],
  ["metro vancouver", "vancouver", "burnaby", "surrey", "richmond", "victoria"],
  ["bay area", "san francisco", "oakland", "berkeley", "palo alto", "san jose", "marin"],
  ["nyc", "new york", "brooklyn", "manhattan", "queens"],
  ["greater boston", "boston", "cambridge", "somerville"],
  ["greater london", "london", "uk", "england"],
  ["uk", "united kingdom"],
  ["benelux", "amsterdam", "rotterdam", "brussels", "antwerp", "netherlands", "belgium"],
  ["dach", "berlin", "munich", "zurich", "basel", "vienna", "germany", "switzerland", "austria"],
  ["anz", "sydney", "melbourne", "wellington", "auckland", "australia", "new zealand"],
];

/** Characters of Chinese and Japanese, which don't put spaces between words. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

const hasWords = (text: string, words: string) => ` ${text} `.includes(` ${words} `);
const hasWordStarting = (text: string, start: string) => ` ${text}`.includes(` ${start}`);

/**
 * The query itself, plus every name of any region it names, or starts to: someone typing "bay" is
 * likely after the Bay Area, but two letters could be anything.
 */
export function expandRegionQuery(query: string): string[] {
  const q = foldText(query);
  if (!q) return [];
  const regions = REGIONS.filter((names) =>
    names.some((name) => hasWords(q, name) || (q.length >= 3 && hasWordStarting(name, q))),
  );
  return [...new Set([q, ...regions.flat()])];
}

/** Whether someone's location, or their country by name or two-letter code, matches a place search. */
export function matchesPlace(
  { location, countryCode }: { location: string | null; countryCode: string | null },
  query: string,
): boolean {
  return placeTextMatches([location, countryName(countryCode), countryCode].filter(Boolean).join(" "), query);
}

/**
 * Whether a place's text has the query in it, or names somewhere in the region the query means. One or
 * two letters have to be a whole word, such as a country's code, except in Chinese and Japanese.
 */
export function placeTextMatches(place: string, query: string): boolean {
  const text = foldText(place);
  if (!text) return false;
  const [q, ...regionNames] = expandRegionQuery(query);
  if (!q) return true;
  return (q.length > 2 || UNSPACED.test(q) ? text.includes(q) : hasWords(text, q)) || regionNames.some((name) => hasWords(text, name));
}
