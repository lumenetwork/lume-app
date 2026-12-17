/**
 * Pure parsers, normalizers, deterministic key builders, and privacy projections for
 * legacy Lume Network SQL dumps and SumApp CSV/JSON relationship exports.
 * Zero Node or Cloudflare imports so it runs unchanged in Workers, Vitest, and Node CLIs.
 */
import { MEDIA_TYPES } from "./media.ts";
import { normalizeEmail } from "./validation.ts";

export type LegacyMemberRecord = {
  legacySource: string;
  legacyId: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
  legacyAvatarUrl: string | null;
  bio: string | null;
  location: string | null;
  countryCode: string | null;
  legacyJoinedAt: Date | null;
  legacyExpiresAt: Date | null;
};

export type LegacyForumCategoryRecord = {
  legacySource: string;
  legacyId: string;
  slug: string;
  name: string;
  description: string;
  isIntroductions: boolean;
  sortOrder: number;
  legacyCreatedAt: Date | null;
};

export type LegacyForumThreadRecord = {
  legacySource: string;
  legacyId: string;
  categoryLegacyId: string | null;
  title: string;
  slug: string;
  authorLegacyId: string | null;
  isPinned: boolean;
  isLocked: boolean;
  /** Null when the legacy record has no date. */
  legacyCreatedAt: Date | null;
  legacyUpdatedAt: Date | null;
};

export type LegacyForumPostRecord = {
  legacySource: string;
  legacyId: string;
  threadLegacyId: string;
  parentPostLegacyId: string | null;
  authorLegacyId: string | null;
  bodyMarkdown: string;
  rawHtml: string | null;
  /** Null when the legacy record has no date. */
  legacyCreatedAt: Date | null;
  legacyUpdatedAt: Date | null;
};

export type LegacyEventRecord = {
  legacySource: string;
  legacyId: string;
  title: string;
  summary: string;
  description: string;
  location: string | null;
  externalUrl: string | null;
  recordingUrl: string | null;
  hostLegacyId: string | null;
  startsAt: Date;
  endsAt: Date | null;
  timeZone: string;
  visibility: "public" | "members";
};

export type LegacyResourceRecord = {
  legacySource: string;
  legacyId: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  kind: "link" | "document" | "video" | "audio" | "newsletter";
  externalUrl: string | null;
  tags: string[];
  authorLegacyId: string | null;
  legacyPublishedAt: Date | null;
  visibility: "public" | "members";
};

export type LegacySurveyAttributeRecord = {
  memberLegacySource: string;
  memberLegacyId: string;
  legacySource: "lume_sql" | "sumapp";
  questionKey: string;
  questionLabel: string;
  answerValues: string[];
  rawText: string | null;
};

export type NormalizedLegacyDataset = {
  legacySource: string;
  members: LegacyMemberRecord[];
  categories: LegacyForumCategoryRecord[];
  threads: LegacyForumThreadRecord[];
  posts: LegacyForumPostRecord[];
  events: LegacyEventRecord[];
  resources: LegacyResourceRecord[];
  surveyAttributes: LegacySurveyAttributeRecord[];
  /** Maps dropped duplicate member legacy_id -> retained member legacy_id. */
  memberIdRemaps: Record<string, string>;
  warnings: string[];
};

export type SumAppNormalizedEdge = {
  legacySource: "sumapp";
  legacyId: string;
  sourceMemberLegacyId: string;
  targetMemberLegacyId: string;
  strength: 1 | 2 | 3 | 4;
  reason: string;
};

export type NormalizedSumAppDataset = {
  members: LegacyMemberRecord[];
  surveyAttributes: LegacySurveyAttributeRecord[];
  edges: SumAppNormalizedEdge[];
  warnings: string[];
};

export type PublicAlumniMapNode = {
  id: string;
  displayName: string;
  firstName: string;
  avatarUrl: string | null;
  countryCode: string | null;
  tags: string[];
  isAlumni: true;
};

const EMAIL_IN_TEXT_RE = /[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/g;

function cleanString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\r\n?/g, "\n").trim();
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const lower = new Map<string, unknown>();
  for (const [key, val] of Object.entries(row)) {
    lower.set(key.toLowerCase().trim(), val);
  }
  for (const name of candidates) {
    const hit = lower.get(name.toLowerCase());
    if (hit !== undefined && hit !== null && String(hit).trim() !== "") return hit;
  }
  return undefined;
}

function parseDateValue(raw: unknown): Date | null {
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const text = cleanString(raw);
  if (!text || text === "0000-00-00" || text.startsWith("0000-00-00")) return null;
  if (/^\d{10}$/.test(text)) return new Date(Number(text) * 1000);
  if (/^\d{13}$/.test(text)) return new Date(Number(text));
  const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(text)
    ? text.replace(" ", "T") + (/(Z|[+-]\d{2}:?\d{2})$/i.test(text) ? "" : "Z")
    : text;
  const parsed = new Date(isoCandidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseBooleanValue(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw !== 0;
  const text = cleanString(raw).toLowerCase();
  return text === "1" || text === "true" || text === "yes" || text === "y";
}

function slugify(value: string, fallback = "item"): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || fallback;
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** Decodes HTML entities in a single pass, so `&amp;lt;` becomes the text `&lt;`, not `<`. */
function decodeHtmlEntities(input: string): string {
  return input.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (entity, decimal, hex, name) => {
    if (decimal || hex) {
      const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return NAMED_ENTITIES[String(name).toLowerCase()] ?? entity;
  });
}

/**
 * Applies a replacement until nothing more matches, so markup split to survive one pass, such as
 * `<scr<script>ipt>`, is removed too.
 */
function replaceUntilStable(input: string, pattern: RegExp, replacement: string): string {
  let out = input;
  let previous: string;
  do {
    previous = out;
    out = out.replace(pattern, replacement);
  } while (out !== previous);
  return out;
}

const SCRIPT_OR_STYLE = /<\s*(script|style)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi;
const ANY_TAG = /<[^>]+>/g;

/**
 * Converts legacy HTML fragments to clean Markdown paragraphs and links. The result is text, which
 * can still contain `<` where the original said `&lt;`: render it escaped, as React does, never as
 * HTML. Links keep their address only if it's a safe public http(s) URL; otherwise only their text.
 */
export function htmlToCleanMarkdown(html: string): string {
  if (!html) return "";
  let out = html.replace(/\r\n?/g, "\n");
  out = replaceUntilStable(out, SCRIPT_OR_STYLE, "");
  out = out.replace(/<\s*br\s*\/?>/gi, "\n");
  out = out.replace(/<\/\s*(p|div|h[1-6]|blockquote)\s*>/gi, "\n\n");
  out = out.replace(/<\s*li\b[^>]*>/gi, "- ");
  out = out.replace(/<\/\s*li\s*>/gi, "\n");
  out = out.replace(/<\s*(strong|b)\b[^>]*>([\s\S]*?)<\/\s*\1\s*>/gi, "**$2**");
  out = out.replace(/<\s*(em|i)\b[^>]*>([\s\S]*?)<\/\s*\1\s*>/gi, "*$2*");
  out = out.replace(
    /<\s*a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/\s*a\s*>/gi,
    (_, href: string, label: string) => {
      const cleanLabel = decodeHtmlEntities(replaceUntilStable(label, ANY_TAG, "")).trim();
      const safeHref = isSafePublicHttpUrl(decodeHtmlEntities(href));
      if (!safeHref) return cleanLabel;
      return cleanLabel ? `[${cleanLabel}](${safeHref})` : safeHref;
    },
  );
  out = replaceUntilStable(out, ANY_TAG, "");
  out = decodeHtmlEntities(out);
  return out
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Strips HTML formatting into single-space plain text summaries and bios. Like
 * `htmlToCleanMarkdown`'s, the result is text to render escaped, never as HTML.
 */
export function stripHtmlToText(html: string): string {
  if (!html) return "";
  let text = replaceUntilStable(html, SCRIPT_OR_STYLE, " ");
  text = text.replace(/<\s*br\s*\/?>/gi, " ").replace(/<\/\s*(p|div|li|h[1-6]|blockquote)\s*>/gi, " ");
  text = replaceUntilStable(text, ANY_TAG, "");
  return decodeHtmlEntities(text).replace(/\s+/g, " ").trim();
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host === "::1" ||
    host === "::" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (/^(fc|fd)[0-9a-f:]+$/i.test(host) || /^fe80:/i.test(host)) return true;

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

/** Validates external URLs and blocks private/loopback/metadata SSRF targets. */
export function isSafePublicHttpUrl(
  raw: unknown,
  options: { httpsOnly?: boolean } = {},
): string | null {
  const text = cleanString(raw);
  if (!text) return null;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return null;
  }
  const protocol = parsed.protocol.toLowerCase();
  if (options.httpsOnly ? protocol !== "https:" : protocol !== "http:" && protocol !== "https:") {
    return null;
  }
  if (parsed.username || parsed.password) return null;
  if (isBlockedHostname(parsed.hostname)) return null;
  return parsed.toString();
}

function fnv32(seed: number, input: string): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Generates a deterministic UUID-shaped R2 object key (`xxxxxxxx-xxxx-5xxx-8xxx-xxxxxxxxxxxx.<ext>`)
 * so re-running legacy imports maps identical assets to the same `media_objects` key.
 */
export function deterministicMediaKey(
  namespace: string,
  legacySource: string,
  legacyId: string,
  rawExt: string,
): string {
  const normalizedExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "");
  const ext = MEDIA_TYPES[normalizedExt] ? normalizedExt : "png";
  const material = `${namespace}\0${legacySource}\0${legacyId}`;

  const h1 = fnv32(0x811c9dc5, `1:${material}`);
  const h2 = fnv32(0x811c9dc5 ^ 0x9e3779b9, `2:${material}`);
  const h3 = fnv32(0x811c9dc5 ^ 0x85ebca6b, `3:${material}`);
  const h4 = fnv32(0x811c9dc5 ^ 0xc2b2ae35, `4:${material}`);

  const bytes = new Uint8Array(16);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, h1, false);
  view.setUint32(4, h2, false);
  view.setUint32(8, h3, false);
  view.setUint32(12, h4, false);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}.${ext}`;
}

export type ParsedSqlInsert = {
  table: string;
  columns: string[] | null;
  rows: unknown[][];
};

function normalizeTableName(raw: string): string {
  const unquoted = raw.replace(/[`"\[\]]/g, "");
  const dot = unquoted.lastIndexOf(".");
  return (dot >= 0 ? unquoted.slice(dot + 1) : unquoted).trim().toLowerCase();
}

function unquoteIdentifier(raw: string): string {
  return raw.trim().replace(/^[`"[]|[`"\]]$/g, "").trim();
}

/**
 * Parses MySQL and Postgres `INSERT INTO ... VALUES (...), (...);` statements into structured
 * rows, handling comments, backslash escapes, doubled single quotes, `NULL`, numbers, and booleans.
 */
export function parseSqlInsertStatements(sqlText: string): ParsedSqlInsert[] {
  const results: ParsedSqlInsert[] = [];
  const text = sqlText.charCodeAt(0) === 0xfeff ? sqlText.slice(1) : sqlText;
  const len = text.length;
  let i = 0;

  const skipWhitespaceAndComments = () => {
    while (i < len) {
      const ch = text[i]!;
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
        i++;
        continue;
      }
      if (ch === "-" && text[i + 1] === "-") {
        i += 2;
        while (i < len && text[i] !== "\n") i++;
        continue;
      }
      if (ch === "#") {
        i++;
        while (i < len && text[i] !== "\n") i++;
        continue;
      }
      if (ch === "/" && text[i + 1] === "*") {
        i += 2;
        while (i < len && !(text[i] === "*" && text[i + 1] === "/")) i++;
        i = Math.min(len, i + 2);
        continue;
      }
      break;
    }
  };

  const readIdentifier = (): string => {
    skipWhitespaceAndComments();
    if (i >= len) return "";
    const quote = text[i];
    if (quote === "`" || quote === '"') {
      i++;
      let buf = "";
      while (i < len) {
        const ch = text[i]!;
        if (ch === quote) {
          if (text[i + 1] === quote) {
            buf += quote;
            i += 2;
            continue;
          }
          i++;
          break;
        }
        buf += ch;
        i++;
      }
      return buf;
    }
    const start = i;
    while (i < len && /[a-zA-Z0-9_$]/.test(text[i]!)) i++;
    return text.slice(start, i);
  };

  const readTableName = (): string => {
    const parts: string[] = [];
    const first = readIdentifier();
    if (!first) return "";
    parts.push(first);
    while (i < len) {
      skipWhitespaceAndComments();
      if (text[i] !== ".") break;
      i++;
      const next = readIdentifier();
      if (next) parts.push(next);
    }
    return normalizeTableName(parts[parts.length - 1] ?? "");
  };

  const readStringLiteral = (): string => {
    const quote = text[i]!;
    i++;
    let out = "";
    while (i < len) {
      const ch = text[i]!;
      if (ch === "\\") {
        const next = text[i + 1];
        if (next === "n") out += "\n";
        else if (next === "r") out += "\r";
        else if (next === "t") out += "\t";
        else if (next === "0") out += "\0";
        else if (next !== undefined) out += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        if (text[i + 1] === quote) {
          out += quote;
          i += 2;
          continue;
        }
        i++;
        break;
      }
      out += ch;
      i++;
    }
    return out;
  };

  const readValue = (): unknown => {
    skipWhitespaceAndComments();
    if (i >= len) return null;
    if (text[i] === "'" || text[i] === '"') {
      return readStringLiteral();
    }
    if ((text[i] === "E" || text[i] === "e") && text[i + 1] === "'") {
      i++;
      return readStringLiteral();
    }
    const start = i;
    while (i < len && text[i] !== "," && text[i] !== ")") i++;
    const token = text.slice(start, i).trim();
    const lower = token.toLowerCase();
    if (lower === "null" || token === "") return null;
    if (lower === "true") return true;
    if (lower === "false") return false;
    if (/^-?\d+(?:\.\d+)?$/.test(token)) {
      const num = Number(token);
      if (Number.isSafeInteger(num) || token.includes(".")) return num;
    }
    return token;
  };

  while (i < len) {
    skipWhitespaceAndComments();
    if (i >= len) break;

    if (text.slice(i, i + 6).toLowerCase() === "insert") {
      const boundaryBefore = i === 0 || !/[a-zA-Z0-9_]/.test(text[i - 1]!);
      const boundaryAfter = i + 6 < len && /[\s/*]/.test(text[i + 6]!);
      if (boundaryBefore && boundaryAfter) {
        i += 6;
        skipWhitespaceAndComments();
        if (text.slice(i, i + 6).toLowerCase() === "ignore") {
          i += 6;
          skipWhitespaceAndComments();
        }
        if (text.slice(i, i + 4).toLowerCase() === "into") {
          i += 4;
          const table = readTableName();
          if (!table) continue;

          let columns: string[] | null = null;
          skipWhitespaceAndComments();
          if (text[i] === "(") {
            i++;
            columns = [];
            while (i < len) {
              skipWhitespaceAndComments();
              if (text[i] === ")") {
                i++;
                break;
              }
              const col = unquoteIdentifier(readIdentifier());
              if (col) columns.push(col);
              skipWhitespaceAndComments();
              if (text[i] === ",") i++;
            }
          }

          skipWhitespaceAndComments();
          if (text.slice(i, i + 6).toLowerCase() !== "values") continue;
          i += 6;

          const rows: unknown[][] = [];
          while (i < len) {
            skipWhitespaceAndComments();
            if (text[i] !== "(") break;
            i++;
            const row: unknown[] = [];
            while (i < len) {
              skipWhitespaceAndComments();
              if (text[i] === ")") {
                i++;
                break;
              }
              row.push(readValue());
              skipWhitespaceAndComments();
              if (text[i] === ",") i++;
            }
            rows.push(row);
            skipWhitespaceAndComments();
            if (text[i] === ",") {
              i++;
              continue;
            }
            break;
          }

          if (rows.length > 0) results.push({ table, columns, rows });
          while (i < len && text[i] !== ";") {
            if (text[i] === "'" || text[i] === '"') readStringLiteral();
            else i++;
          }
          if (text[i] === ";") i++;
          continue;
        }
      }
    }

    if (text[i] === "'" || text[i] === '"') {
      readStringLiteral();
    } else {
      i++;
    }
  }

  return results;
}

/** RFC 4180 CSV parser supporting UTF-8 BOM, quoted multiline values, and `""` escapes. */
export function parseCsvRows(csvText: string): Record<string, string>[] {
  const input = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((value) => value.trim() !== ""));
  if (nonEmpty.length < 2) return [];
  const headers = nonEmpty[0]!.map((h) => h.trim());

  return nonEmpty.slice(1).map((values) => {
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      record[key] = (values[c] ?? "").trim();
    }
    return record;
  });
}

export type ExtractedSqlTables = {
  members: Record<string, unknown>[];
  categories: Record<string, unknown>[];
  threads: Record<string, unknown>[];
  posts: Record<string, unknown>[];
  events: Record<string, unknown>[];
  resources: Record<string, unknown>[];
};

function rowsToObjects(insert: ParsedSqlInsert): Record<string, unknown>[] {
  const cols = insert.columns ?? [];
  return insert.rows.map((values) => {
    const obj: Record<string, unknown> = {};
    for (let idx = 0; idx < values.length; idx++) {
      const col = cols[idx] ?? `col_${idx}`;
      obj[col] = values[idx];
    }
    return obj;
  });
}

const TABLE_BUCKET_MATCHERS: [keyof ExtractedSqlTables, string[]][] = [
  ["members", ["users", "members", "lume_users", "lume_members", "user_archive", "accounts"]],
  ["categories", ["forum_categories", "categories", "discussion_categories", "boards"]],
  ["threads", ["forum_threads", "forum_topics", "threads", "topics", "discussions"]],
  ["posts", ["forum_posts", "forum_replies", "posts", "replies", "comments"]],
  ["events", ["events", "salons", "calendar_events", "legacy_events"]],
  ["resources", ["resources", "commons_resources", "library_items", "shared_resources", "documents"]],
];

/** Extracts known legacy Lume entity tables from SQL `INSERT` statements. */
export function extractLegacyTablesFromSql(sqlText: string): ExtractedSqlTables {
  const tables: ExtractedSqlTables = {
    members: [],
    categories: [],
    threads: [],
    posts: [],
    events: [],
    resources: [],
  };

  for (const stmt of parseSqlInsertStatements(sqlText)) {
    for (const [bucket, names] of TABLE_BUCKET_MATCHERS) {
      if (names.includes(stmt.table)) {
        tables[bucket].push(...rowsToObjects(stmt));
        break;
      }
    }
  }

  return tables;
}

function normalizeCountryCode(raw: unknown): string | null {
  const code = cleanString(raw).toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

function splitDisplayName(displayName: string): { firstName: string | null; lastName: string | null } {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: null, lastName: null };
  if (parts.length === 1) return { firstName: parts[0]!, lastName: null };
  return { firstName: parts[0]!, lastName: parts.slice(1).join(" ") };
}

function normalizeMemberRow(
  row: Record<string, unknown>,
  legacySource: string,
  index: number,
): LegacyMemberRecord {
  const rawId = cleanString(pickField(row, ["id", "legacy_id", "user_id", "member_id", "uid"]));
  const email = normalizeEmail(pickField(row, ["email", "email_address", "mail"]));
  const rawFirst = cleanString(pickField(row, ["first_name", "firstname", "given_name"])) || null;
  const rawLast = cleanString(pickField(row, ["last_name", "lastname", "family_name"])) || null;
  const rawDisplay = cleanString(
    pickField(row, ["display_name", "name", "full_name", "username"]),
  );

  const combined = rawDisplay || [rawFirst, rawLast].filter(Boolean).join(" ") || email?.split("@")[0] || `Member ${rawId || index + 1}`;
  const split = splitDisplayName(combined);
  const firstName = rawFirst ?? split.firstName;
  const lastName = rawLast ?? split.lastName;

  const rawBio = cleanString(pickField(row, ["bio", "short_bio", "about", "introduction", "description"]));
  const bio = rawBio ? stripHtmlToText(rawBio) : null;
  const location = cleanString(pickField(row, ["location", "city", "region", "address"])) || null;
  const countryCode = normalizeCountryCode(pickField(row, ["country_code", "country"]));
  const avatarCandidate = pickField(row, ["avatar_url", "legacy_avatar_url", "photo_url", "avatar", "image_url"]);
  const legacyAvatarUrl = isSafePublicHttpUrl(avatarCandidate);

  const legacyJoinedAt = parseDateValue(pickField(row, ["joined_at", "legacy_joined_at", "created_at", "date_joined"]));
  const legacyExpiresAt = parseDateValue(pickField(row, ["expires_at", "legacy_expires_at", "membership_expires_at"]));

  return {
    legacySource,
    legacyId: rawId || email || `row-${index + 1}`,
    email,
    firstName,
    lastName,
    displayName: combined,
    legacyAvatarUrl,
    bio: bio || null,
    location,
    countryCode,
    legacyJoinedAt,
    legacyExpiresAt,
  };
}

function moreRecentScore(member: LegacyMemberRecord): number {
  return (member.legacyExpiresAt?.getTime() ?? 0) + (member.legacyJoinedAt?.getTime() ?? 0);
}

/**
 * Normalizes extracted SQL/JSON records into idempotent `user_archive`, legacy forum, event,
 * resource, and survey attribute entities. Deduplicates colliding member emails safely.
 */
export function normalizeLegacyLumeDataset(
  raw: Partial<ExtractedSqlTables> & { surveyAttributes?: Record<string, unknown>[] },
  options: { legacySource?: string } = {},
): NormalizedLegacyDataset {
  const legacySource = cleanString(options.legacySource) || "lume_sql";
  const warnings: string[] = [];
  const memberIdRemaps: Record<string, string> = {};

  const membersById = new Map<string, LegacyMemberRecord>();
  const emailToLegacyId = new Map<string, string>();

  for (const [idx, row] of (raw.members ?? []).entries()) {
    const candidate = normalizeMemberRow(row, legacySource, idx);

    if (candidate.email) {
      const existingId = emailToLegacyId.get(candidate.email);
      if (existingId && existingId !== candidate.legacyId) {
        const existing = membersById.get(existingId)!;
        if (moreRecentScore(candidate) > moreRecentScore(existing)) {
          membersById.delete(existingId);
          membersById.set(candidate.legacyId, candidate);
          emailToLegacyId.set(candidate.email, candidate.legacyId);
          memberIdRemaps[existingId] = candidate.legacyId;
          warnings.push(
            `Duplicate email ${candidate.email}: merged legacy member ${existingId} into newer ${candidate.legacyId}.`,
          );
        } else {
          memberIdRemaps[candidate.legacyId] = existingId;
          warnings.push(
            `Duplicate email ${candidate.email}: skipped ${candidate.legacyId} in favor of ${existingId}.`,
          );
        }
        continue;
      }
      emailToLegacyId.set(candidate.email, candidate.legacyId);
    }

    membersById.set(candidate.legacyId, candidate);
  }

  const resolveMemberId = (rawId: unknown): string | null => {
    const id = cleanString(rawId);
    if (!id) return null;
    const target = memberIdRemaps[id] ?? id;
    return membersById.has(target) ? target : null;
  };

  const categoriesMap = new Map<string, LegacyForumCategoryRecord>();
  for (const [idx, row] of (raw.categories ?? []).entries()) {
    const legacyId = cleanString(pickField(row, ["id", "legacy_id", "category_id"])) || `cat-${idx + 1}`;
    const name = cleanString(pickField(row, ["name", "title"])) || `Category ${legacyId}`;
    const slug = cleanString(pickField(row, ["slug"])) || slugify(name, `cat-${legacyId}`);
    const description = stripHtmlToText(cleanString(pickField(row, ["description", "summary"])));
    const isIntroductions =
      parseBooleanValue(pickField(row, ["is_introductions"])) ||
      /(^|\b)intro(duction)?s?\b/i.test(name) ||
      /(^|-)intro(duction)?s?($|-)/i.test(slug);
    const sortOrder = Number(pickField(row, ["sort_order", "position", "order"]) ?? idx) || 0;
    const legacyCreatedAt = parseDateValue(pickField(row, ["created_at", "legacy_created_at"]));

    categoriesMap.set(legacyId, {
      legacySource,
      legacyId,
      slug,
      name,
      description,
      isIntroductions,
      sortOrder: Math.trunc(sortOrder),
      legacyCreatedAt,
    });
  }

  const threadsMap = new Map<string, LegacyForumThreadRecord>();
  for (const [idx, row] of (raw.threads ?? []).entries()) {
    const legacyId = cleanString(pickField(row, ["id", "legacy_id", "thread_id", "topic_id"])) || `thread-${idx + 1}`;
    const categoryRaw = cleanString(pickField(row, ["category_id", "board_id", "forum_id"]));
    const categoryLegacyId = categoryRaw && categoriesMap.has(categoryRaw) ? categoryRaw : null;
    const title = stripHtmlToText(cleanString(pickField(row, ["title", "subject", "name"]))) || `Thread ${legacyId}`;
    const slug = cleanString(pickField(row, ["slug"])) || slugify(title, `thread-${legacyId}`);
    const authorLegacyId = resolveMemberId(pickField(row, ["author_id", "user_id", "member_id", "created_by"]));
    const legacyCreatedAt = parseDateValue(pickField(row, ["created_at", "legacy_created_at"]));
    const legacyUpdatedAt = parseDateValue(pickField(row, ["updated_at", "legacy_updated_at"]));

    threadsMap.set(legacyId, {
      legacySource,
      legacyId,
      categoryLegacyId,
      title,
      slug,
      authorLegacyId,
      isPinned: parseBooleanValue(pickField(row, ["is_pinned", "pinned", "sticky"])),
      isLocked: parseBooleanValue(pickField(row, ["is_locked", "locked", "closed"])),
      legacyCreatedAt,
      legacyUpdatedAt,
    });
  }

  const postsMap = new Map<string, LegacyForumPostRecord>();
  for (const [idx, row] of (raw.posts ?? []).entries()) {
    const legacyId = cleanString(pickField(row, ["id", "legacy_id", "post_id"])) || `post-${idx + 1}`;
    const threadLegacyId = cleanString(pickField(row, ["thread_id", "topic_id", "discussion_id"]));
    if (!threadLegacyId || !threadsMap.has(threadLegacyId)) {
      warnings.push(`Skipped post ${legacyId}: missing referenced thread ${threadLegacyId || "(empty)"}.`);
      continue;
    }
    const parentRaw = cleanString(pickField(row, ["parent_post_id", "parent_id", "reply_to_id"]));
    const rawHtml = cleanString(pickField(row, ["body_html", "raw_html", "html", "body", "content"]));
    const explicitMarkdown = cleanString(pickField(row, ["body_markdown", "markdown"]));
    const bodyMarkdown = explicitMarkdown || htmlToCleanMarkdown(rawHtml);
    if (!bodyMarkdown) continue;

    postsMap.set(legacyId, {
      legacySource,
      legacyId,
      threadLegacyId,
      parentPostLegacyId: parentRaw && parentRaw !== legacyId ? parentRaw : null,
      authorLegacyId: resolveMemberId(pickField(row, ["author_id", "user_id", "member_id"])),
      bodyMarkdown,
      rawHtml: rawHtml && rawHtml !== bodyMarkdown ? rawHtml : null,
      legacyCreatedAt: parseDateValue(pickField(row, ["created_at", "legacy_created_at"])),
      legacyUpdatedAt: parseDateValue(pickField(row, ["updated_at", "legacy_updated_at"])),
    });
  }

  const eventsMap = new Map<string, LegacyEventRecord>();
  for (const [idx, row] of (raw.events ?? []).entries()) {
    const legacyId = cleanString(pickField(row, ["id", "legacy_id", "event_id"])) || `event-${idx + 1}`;
    const title = stripHtmlToText(cleanString(pickField(row, ["title", "name"])));
    const startsAt = parseDateValue(pickField(row, ["starts_at", "start_at", "start_time", "date"]));
    if (!title || !startsAt) {
      warnings.push(`Skipped event ${legacyId}: missing title or valid start timestamp.`);
      continue;
    }
    const rawEnds = parseDateValue(pickField(row, ["ends_at", "end_at", "end_time"]));
    const endsAt = rawEnds && rawEnds.getTime() >= startsAt.getTime() ? rawEnds : null;
    if (rawEnds && !endsAt) {
      warnings.push(`Event ${legacyId}: ignored ends_at earlier than starts_at.`);
    }

    const vis = cleanString(pickField(row, ["visibility", "is_public"])).toLowerCase();
    const visibility = vis === "public" || vis === "1" || vis === "true" ? "public" : "members";

    eventsMap.set(legacyId, {
      legacySource,
      legacyId,
      title,
      summary: stripHtmlToText(cleanString(pickField(row, ["summary", "excerpt"]))).slice(0, 400),
      description: htmlToCleanMarkdown(cleanString(pickField(row, ["description", "body", "notes"]))),
      location: cleanString(pickField(row, ["location", "venue"])) || null,
      externalUrl: isSafePublicHttpUrl(pickField(row, ["external_url", "url", "registration_url"])),
      recordingUrl: isSafePublicHttpUrl(pickField(row, ["recording_url", "video_url"])),
      hostLegacyId: resolveMemberId(pickField(row, ["host_id", "author_id", "organizer_id", "user_id"])),
      startsAt,
      endsAt,
      timeZone: cleanString(pickField(row, ["time_zone", "timezone", "tz"])) || "UTC",
      visibility,
    });
  }

  const resourcesMap = new Map<string, LegacyResourceRecord>();
  for (const [idx, row] of (raw.resources ?? []).entries()) {
    const legacyId = cleanString(pickField(row, ["id", "legacy_id", "resource_id"])) || `resource-${idx + 1}`;
    const title = stripHtmlToText(cleanString(pickField(row, ["title", "name"])));
    if (!title) {
      warnings.push(`Skipped resource ${legacyId}: missing title.`);
      continue;
    }
    const rawKind = cleanString(pickField(row, ["kind", "type", "resource_type"])).toLowerCase();
    const kind: LegacyResourceRecord["kind"] =
      rawKind === "document" || rawKind === "pdf" || rawKind === "file"
        ? "document"
        : rawKind === "video" || rawKind === "recording"
          ? "video"
          : rawKind === "audio" || rawKind === "podcast"
            ? "audio"
            : rawKind === "newsletter" || rawKind === "update"
              ? "newsletter"
              : "link";

    const rawTags = pickField(row, ["tags", "topics", "categories"]);
    const tags = Array.isArray(rawTags)
      ? rawTags.map((t) => cleanString(t)).filter(Boolean)
      : cleanString(rawTags)
          .split(/[;,]/)
          .map((t) => t.trim())
          .filter(Boolean);

    const vis = cleanString(pickField(row, ["visibility", "is_public"])).toLowerCase();
    const visibility = vis === "public" || vis === "1" || vis === "true" ? "public" : "members";

    resourcesMap.set(legacyId, {
      legacySource,
      legacyId,
      title,
      summary: stripHtmlToText(cleanString(pickField(row, ["summary", "excerpt", "description"]))).slice(0, 500),
      bodyMarkdown: htmlToCleanMarkdown(cleanString(pickField(row, ["body_markdown", "body", "content", "description"]))),
      kind,
      externalUrl: isSafePublicHttpUrl(pickField(row, ["external_url", "url", "file_url", "link"])),
      tags: Array.from(new Set(tags)),
      authorLegacyId: resolveMemberId(pickField(row, ["author_id", "user_id", "member_id", "created_by"])),
      legacyPublishedAt: parseDateValue(pickField(row, ["published_at", "legacy_published_at", "created_at"])),
      visibility,
    });
  }

  return {
    legacySource,
    members: Array.from(membersById.values()),
    categories: Array.from(categoriesMap.values()),
    threads: Array.from(threadsMap.values()),
    posts: Array.from(postsMap.values()),
    events: Array.from(eventsMap.values()),
    resources: Array.from(resourcesMap.values()),
    surveyAttributes: [],
    memberIdRemaps,
    warnings,
  };
}

function mapSumAppStrength(raw: unknown): 1 | 2 | 3 | 4 | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const rounded = Math.round(raw);
    if (rounded >= 1 && rounded <= 4) return rounded as 1 | 2 | 3 | 4;
    return null;
  }
  const text = cleanString(raw).toLowerCase();
  if (!text) return null;
  if (/^[1-4]$/.test(text)) return Number(text) as 1 | 2 | 3 | 4;
  if (text.includes("weekly") || text.includes("daily") || text.includes("close") || text.includes("strong")) {
    return 4;
  }
  if (text.includes("month") || text.includes("regular") || text.includes("collaborat")) {
    return 3;
  }
  if (text.includes("year") || text.includes("few times") || text.includes("acquaint")) {
    return 2;
  }
  if (text.includes("once") || text.includes("met") || text.includes("know of")) {
    return 1;
  }
  return null;
}

const SUMAPP_CORE_COLUMNS = new Set([
  "id",
  "member_id",
  "legacy_id",
  "sumapp_id",
  "email",
  "email_address",
  "name",
  "display_name",
  "full_name",
  "first_name",
  "last_name",
  "bio",
  "location",
  "city",
  "region",
  "country",
  "country_code",
  "avatar_url",
  "photo_url",
  "image_url",
]);

/**
 * Normalizes SumApp member records (plus arbitrary survey columns) and relationship edges.
 * Resolves endpoints by SumApp ID or normalized email, removes self-loops, and merges duplicate
 * `(source, target)` edges by keeping the strongest rating and combining notes.
 */
export function normalizeSumAppExport(input: {
  members: Record<string, unknown>[];
  edges: Record<string, unknown>[];
}): NormalizedSumAppDataset {
  const warnings: string[] = [];
  const membersMap = new Map<string, LegacyMemberRecord>();
  const lookupByEmail = new Map<string, string>();
  const lookupById = new Map<string, string>();
  const surveyAttributes: LegacySurveyAttributeRecord[] = [];

  for (const [idx, row] of input.members.entries()) {
    const sumappId = cleanString(pickField(row, ["id", "sumapp_id", "member_id", "legacy_id"])) || `sumapp-${idx + 1}`;
    const member = normalizeMemberRow({ ...row, id: sumappId }, "sumapp", idx);
    membersMap.set(member.legacyId, member);
    lookupById.set(sumappId.toLowerCase(), member.legacyId);
    if (member.email) lookupByEmail.set(member.email, member.legacyId);

    for (const [colKey, colVal] of Object.entries(row)) {
      if (SUMAPP_CORE_COLUMNS.has(colKey.toLowerCase().trim())) continue;
      const rawText = cleanString(colVal);
      if (!rawText) continue;
      const questionKey = slugify(colKey, "question").replace(/-/g, "_");
      const answerValues = rawText
        .split(/[;|,]/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0 && !EMAIL_IN_TEXT_RE.test(part));

      surveyAttributes.push({
        memberLegacySource: "sumapp",
        memberLegacyId: member.legacyId,
        legacySource: "sumapp",
        questionKey,
        questionLabel: colKey.trim(),
        answerValues: Array.from(new Set(answerValues)),
        rawText,
      });
    }
  }

  const resolveEndpoint = (rawRef: unknown): string | null => {
    const text = cleanString(rawRef);
    if (!text) return null;
    const asEmail = normalizeEmail(text);
    if (asEmail && lookupByEmail.has(asEmail)) return lookupByEmail.get(asEmail)!;
    return lookupById.get(text.toLowerCase()) ?? null;
  };

  const edgeMap = new Map<string, SumAppNormalizedEdge>();
  for (const [idx, row] of input.edges.entries()) {
    const sourceId = resolveEndpoint(
      pickField(row, ["source", "from", "source_id", "from_id", "source_email", "from_email"]),
    );
    const targetId = resolveEndpoint(
      pickField(row, ["target", "to", "target_id", "to_id", "target_email", "to_email"]),
    );
    if (!sourceId || !targetId) {
      warnings.push(`Skipped SumApp edge row ${idx + 1}: unresolved endpoint.`);
      continue;
    }
    if (sourceId === targetId) {
      warnings.push(`Skipped SumApp self-loop edge on ${sourceId}.`);
      continue;
    }
    const strength = mapSumAppStrength(
      pickField(row, ["strength", "weight", "value", "connection_strength", "rating"]),
    );
    if (!strength) {
      warnings.push(`Skipped SumApp edge ${sourceId}->${targetId}: unrecognized strength value.`);
      continue;
    }

    const reason = cleanString(pickField(row, ["reason", "context", "note", "notes", "how_connected"]))
      .replace(/\s+/g, " ")
      .slice(0, 1000);
    const pairKey = `${sourceId}->${targetId}`;
    const existing = edgeMap.get(pairKey);

    if (!existing) {
      edgeMap.set(pairKey, {
        legacySource: "sumapp",
        legacyId: `sumapp:${pairKey}`,
        sourceMemberLegacyId: sourceId,
        targetMemberLegacyId: targetId,
        strength,
        reason,
      });
      continue;
    }

    const mergedReason = [existing.reason, reason]
      .filter(Boolean)
      .filter((item, pos, arr) => arr.indexOf(item) === pos)
      .join(" | ")
      .slice(0, 1000);

    edgeMap.set(pairKey, {
      ...existing,
      strength: Math.max(existing.strength, strength) as 1 | 2 | 3 | 4,
      reason: mergedReason,
    });
  }

  return {
    members: Array.from(membersMap.values()),
    surveyAttributes,
    edges: Array.from(edgeMap.values()),
    warnings,
  };
}

/**
 * Projects an unclaimed `user_archive` row for the optional Network Map Alumni layer (`MIG-2`).
 * Explicitly omits `email` and raw street `location`, and scrubs email strings from survey tags.
 */
export function toPublicAlumniMapNode(
  archive: {
    id: string;
    displayName: string;
    firstName?: string | null;
    avatarR2Key?: string | null;
    countryCode?: string | null;
  },
  attributes: { answerValues: string[] }[] = [],
): PublicAlumniMapNode {
  const firstName =
    cleanString(archive.firstName) ||
    cleanString(archive.displayName).split(/\s+/)[0] ||
    "Member";
  const tags = Array.from(
    new Set(
      attributes
        .flatMap((attr) => attr.answerValues)
        .map((val) => val.replace(EMAIL_IN_TEXT_RE, "").trim())
        .filter((val) => val.length > 0 && val.length <= 80),
    ),
  );

  return {
    id: `archive:${archive.id}`,
    displayName: cleanString(archive.displayName) || firstName,
    firstName,
    avatarUrl: archive.avatarR2Key ? `/media/${archive.avatarR2Key}` : null,
    countryCode: normalizeCountryCode(archive.countryCode),
    tags,
    isAlumni: true,
  };
}

export function summarizeLegacyImportPlan(dataset: NormalizedLegacyDataset) {
  return {
    legacySource: dataset.legacySource,
    counts: {
      members: dataset.members.length,
      categories: dataset.categories.length,
      threads: dataset.threads.length,
      posts: dataset.posts.length,
      events: dataset.events.length,
      resources: dataset.resources.length,
      remappedDuplicateMembers: Object.keys(dataset.memberIdRemaps).length,
    },
    warnings: dataset.warnings,
  };
}

export function summarizeSumAppImportPlan(dataset: NormalizedSumAppDataset) {
  return {
    legacySource: "sumapp" as const,
    counts: {
      members: dataset.members.length,
      surveyAttributes: dataset.surveyAttributes.length,
      edges: dataset.edges.length,
    },
    warnings: dataset.warnings,
  };
}
