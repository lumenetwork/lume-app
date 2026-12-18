/**
 * Search behind the profile forms' time zone picker. A member types a city, a plain-English name
 * such as "Eastern" or "India", a zone name, an abbreviation such as "PST" or an offset such as
 * "+5:30", and gets the best-matching IANA zones. IANA names each zone for a city, so without the
 * plain-English names "Pacific" would list only Pacific Ocean islands.
 */

import { utcOffsetMinutes } from "~/lib/zoned-time";

export type TimeZoneOption = {
  /** The IANA name that's saved, such as "America/Argentina/Buenos_Aires". */
  zone: string;
  /** "Buenos Aires, Argentina" */
  city: string;
  /** "America"; empty for UTC. */
  region: string;
  /** The browser's plain-English name, such as "Eastern Time" or "India Standard Time". */
  name: string;
  /** "UTC−03:00" */
  offset: string;
  offsetMinutes: number;
  /** Normalized city, zone name and abbreviation, for matching. */
  search: string;
};

/**
 * Browsers list some zones by names IANA has since replaced, and accept both. The picker offers
 * the current name, so a search for "Kolkata" or "Kyiv" finds them.
 */
const CURRENT_ZONE_NAMES: Record<string, string> = {
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Mendoza": "America/Argentina/Mendoza",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Etc/UTC": "UTC",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};

export function currentZoneName(zone: string): string {
  return CURRENT_ZONE_NAMES[zone] ?? zone;
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_/,\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function offsetLabel(minutes: number): string {
  if (minutes === 0) return "UTC";
  const abs = Math.abs(minutes);
  const hours = String(Math.floor(abs / 60)).padStart(2, "0");
  const mins = String(abs % 60).padStart(2, "0");
  return `UTC${minutes > 0 ? "+" : "−"}${hours}:${mins}`;
}

function zoneName(zone: string, instant: Date, style: "short" | "longGeneric"): string {
  return (
    new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: style })
      .formatToParts(instant)
      .find((part) => part.type === "timeZoneName")?.value ?? ""
  );
}

/** The zone's short name in English, such as "EST", when it has a lettered one. */
function abbreviation(zone: string, instant: Date): string {
  const name = zoneName(zone, instant, "short");
  return /^[A-Z]{2,5}$/.test(name) ? name : "";
}

export function buildTimeZoneOptions(zones: string[], instant: Date = new Date()): TimeZoneOption[] {
  const names = [...new Set(zones.map(currentZoneName))];
  return names.map((zone) => {
    const [region = "", ...rest] = zone.split("/");
    // "America/Argentina/Buenos_Aires" reads as "Buenos Aires, Argentina".
    const city = (rest.length ? rest.reverse().join(", ") : zone).replace(/_/g, " ");
    const offsetMinutes = utcOffsetMinutes(zone, instant);
    // "Eastern Time" rather than "Eastern Standard Time", so it holds all year.
    const name = zoneName(zone, instant, "longGeneric");
    return {
      zone,
      city,
      region: rest.length ? region : "",
      name,
      offset: offsetLabel(offsetMinutes),
      offsetMinutes,
      search: normalize(`${city} ${name} ${zone} ${abbreviation(zone, instant)}`),
    };
  });
}

/** "+5", "utc-8", "GMT+05:30" as minutes ahead of UTC; null if the query isn't an offset. */
function parseOffsetQuery(query: string): number | null {
  const match = /^(?:utc|gmt)?\s*([+\-−])\s*(\d{1,2})(?::?(\d{2}))?$/i.exec(query.trim());
  if (!match) return null;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === "+" ? minutes : -minutes;
}

/** Whether `text` begins with `query` as whole words: "india standard time" for "india". */
function startsWithWords(text: string, query: string): boolean {
  return text === query || text.startsWith(`${query} `);
}

/**
 * Lower is better; null when the option doesn't match. Whole words at the start of the city or
 * plain-English name come first, then partial words, then a word anywhere, such as the region. So
 * "india" lists India Standard Time before Indianapolis, "pacific" lists Pacific Time before
 * Pacific islands, and "eastern" lists Eastern Time before Australian Eastern Time.
 */
function score(option: TimeZoneOption, query: string, offset: number | null): number | null {
  if (offset !== null) return option.offsetMinutes === offset ? 4 : null;
  const city = normalize(option.city);
  const name = normalize(option.name);
  if (city === query || name === query || normalize(option.zone) === query) return 0;
  if (startsWithWords(city, query) || startsWithWords(name, query)) return 1;
  if (city.startsWith(query)) return 2;
  if (name.startsWith(query)) return 3;
  if (` ${option.search}`.includes(` ${query}`)) return 4;
  if (option.search.includes(query)) return 5;
  return null;
}

/** Best matches first. An offset matches dozens of zones, so the limit is generous; the list scrolls. */
export function searchTimeZones(options: TimeZoneOption[], text: string, limit = 60): TimeZoneOption[] {
  const query = normalize(text);
  if (!query) return [];
  const offset = parseOffsetQuery(text);
  return options
    .flatMap((option) => {
      const s = score(option, query, offset);
      return s === null ? [] : [{ option, s }];
    })
    // Among equal matches, main cities before sub-zones such as "New Salem, North Dakota".
    .sort(
      (a, b) =>
        a.s - b.s ||
        Number(a.option.city.includes(",")) - Number(b.option.city.includes(",")) ||
        a.option.city.localeCompare(b.option.city),
    )
    .slice(0, limit)
    .map(({ option }) => option);
}

/**
 * The zone that typed text clearly means: a zone name in any case, or a city only one zone is
 * named for ("toronto"). Null when it's ambiguous or unknown.
 */
export function resolveTimeZone(options: TimeZoneOption[], text: string): string | null {
  const query = normalize(text);
  if (!query) return null;
  const exact = options.filter(
    (option) => normalize(option.zone) === query || normalize(option.city) === query,
  );
  return exact.length === 1 ? exact[0]!.zone : null;
}
