/**
 * The Desire Wall's rules (DES-1..6): note sizes from +1 counts, canvas bounds, link validation,
 * arrow geometry, and parsing of the wall's form posts. Pure, so the canvas and the server agree.
 */

export const WALL_WIDTH = 3200;
export const WALL_HEIGHT = 2000;
/** A note's footprint at scale 1, in canvas units. */
export const NOTE_WIDTH = 200;
export const NOTE_HEIGHT = 150;

export const DESIRE_TITLE_MAX = 120;
export const DESIRE_BODY_MAX = 4000;
export const DESIRE_COMMENT_MAX = 2000;

export const DESIRE_COLORS = [
  { value: "yellow", label: "Yellow", fill: "#fff27c", edge: "#e6d25c" },
  { value: "pink", label: "Pink", fill: "#ffd1e1", edge: "#e89ab6" },
  { value: "blue", label: "Blue", fill: "#b3d6ec", edge: "#8fbbe8" },
  { value: "green", label: "Green", fill: "#d4f5d0", edge: "#93cf8b" },
  { value: "purple", label: "Purple", fill: "#b2a9ff", edge: "#8a80e6" },
  { value: "orange", label: "Orange", fill: "#ffe0c2", edge: "#eeb07a" },
] as const;

export type DesireColor = (typeof DESIRE_COLORS)[number]["value"];

export const DESIRE_CATEGORIES = [
  { value: "general", label: "General" },
  { value: "learning", label: "Learning & study" },
  { value: "practice", label: "Practice together" },
  { value: "gathering", label: "Salon or gathering" },
  { value: "collaboration", label: "Collaboration" },
  { value: "support", label: "Support & care" },
] as const;

export type DesireCategory = (typeof DESIRE_CATEGORIES)[number]["value"];

export const DESIRE_STATUSES = ["open", "scheduled", "circle_formed", "archived"] as const;
export type DesireStatus = (typeof DESIRE_STATUSES)[number];

export function colorOf(value: string) {
  return DESIRE_COLORS.find((c) => c.value === value) ?? DESIRE_COLORS[0];
}

/**
 * How much bigger a note draws as people +1 it: grows with the log of its votes, so the first few
 * supporters show clearly and a popular note doesn't swallow the wall. 1 with no votes, at most 1.8.
 */
export function stickyScale(votes: number): number {
  const count = Number.isFinite(votes) ? Math.max(0, Math.floor(votes)) : 0;
  return Math.min(1.8, 1 + 0.2 * Math.log2(1 + count));
}

/** Keeps a note's top-left corner on the wall, so the whole note stays reachable. */
export function clampPosition(x: number, y: number): { x: number; y: number } {
  const safe = (value: number) => (Number.isFinite(value) ? value : 0);
  return {
    x: Math.round(Math.min(Math.max(safe(x), 0), WALL_WIDTH - NOTE_WIDTH)),
    y: Math.round(Math.min(Math.max(safe(y), 0), WALL_HEIGHT - NOTE_HEIGHT)),
  };
}

/** Where a new note lands when the poster hasn't placed it: spread on a golden-angle spiral from the centre. */
export function defaultPosition(index: number): { x: number; y: number } {
  const angle = index * 2.399963229728653;
  const radius = 60 * Math.sqrt(index);
  return clampPosition(
    WALL_WIDTH / 2 - NOTE_WIDTH / 2 + radius * Math.cos(angle),
    WALL_HEIGHT / 2 - NOTE_HEIGHT / 2 + radius * Math.sin(angle),
  );
}

export type DesireLinkPair = { fromDesireId: string; toDesireId: string };

/** The same pair of notes, whichever way round, gives the same key. */
export function linkKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/** Whether a new arrow between two notes is allowed: no self-loops, no second arrow between the same two notes. */
export function validateDesireLink(
  fromDesireId: string,
  toDesireId: string,
  existing: readonly DesireLinkPair[],
): { ok: true } | { ok: false; error: string } {
  if (fromDesireId === toDesireId) return { ok: false, error: "A note can't link to itself." };
  const key = linkKey(fromDesireId, toDesireId);
  if (existing.some((link) => linkKey(link.fromDesireId, link.toDesireId) === key)) {
    return { ok: false, error: "Those notes are already linked." };
  }
  return { ok: true };
}

/** A note's centre on the canvas, given its corner and scale. */
export function noteCenter(note: { posX: number; posY: number; votes: number }): { x: number; y: number } {
  const scale = stickyScale(note.votes);
  return { x: note.posX + (NOTE_WIDTH * scale) / 2, y: note.posY + (NOTE_HEIGHT * scale) / 2 };
}

/** An SVG path for a gently curved arrow between two points, bowing to the left of travel. */
export function curvedArrowPath(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const bow = 0.18;
  const cx = mx - dy * bow;
  const cy = my + dx * bow;
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M ${r(from.x)} ${r(from.y)} Q ${r(cx)} ${r(cy)} ${r(to.x)} ${r(to.y)}`;
}

/** Who may move, edit or archive a note: its author or an Admin. Only Admins once the author's account is deleted. */
export function canManageDesire(desire: { authorId: string | null }, viewer: { id: string; isAdmin: boolean }): boolean {
  return viewer.isAdmin || desire.authorId === viewer.id;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID_RE.test(value);

/** Desire ids from a comma-separated list such as `/events/new?desires=a,b`, valid and unique. */
export function parseDesireIdList(value: string | null | undefined, max = 20): string[] {
  if (!value) return [];
  return [...new Set(value.split(",").map((part) => part.trim().toLowerCase()).filter(isUuid))].slice(0, max);
}

export type DesireWallMutation =
  | {
      intent: "create";
      title: string;
      body: string;
      category: DesireCategory;
      color: DesireColor;
      posX: number | null;
      posY: number | null;
    }
  | { intent: "update"; desireId: string; title: string; body: string; category: DesireCategory; color: DesireColor }
  | { intent: "move"; desireId: string; posX: number; posY: number }
  | { intent: "vote"; desireId: string; on: boolean }
  | { intent: "link"; fromDesireId: string; toDesireId: string }
  | { intent: "unlink"; linkId: string }
  | { intent: "comment"; desireId: string; body: string }
  | { intent: "delete_comment"; commentId: string }
  | { intent: "archive"; desireId: string };

type Parsed = { ok: true; value: DesireWallMutation } | { ok: false; error: string };

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const multiline = (form: FormData, key: string) => String(form.get(key) ?? "").replace(/\r\n/g, "\n").trim();

function parseNoteFields(form: FormData) {
  const title = text(form, "title").replace(/\s+/g, " ");
  const body = multiline(form, "body");
  if (!title) return { ok: false as const, error: "Give your desire a short title." };
  if (title.length > DESIRE_TITLE_MAX) return { ok: false as const, error: `Keep the title under ${DESIRE_TITLE_MAX} characters.` };
  if (body.length > DESIRE_BODY_MAX) return { ok: false as const, error: `Keep the details under ${DESIRE_BODY_MAX} characters.` };
  const rawCategory = text(form, "category");
  const rawColor = text(form, "color");
  const category = (DESIRE_CATEGORIES.find((c) => c.value === rawCategory)?.value ?? "general") as DesireCategory;
  const color = (DESIRE_COLORS.find((c) => c.value === rawColor)?.value ?? "yellow") as DesireColor;
  return { ok: true as const, title, body, category, color };
}

function optionalNumber(form: FormData, key: string): number | null {
  const raw = form.get(key);
  if (raw === null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** Parses one of the Desire Wall's form posts, by its `intent`. */
export function parseDesireWallForm(form: FormData): Parsed {
  const intent = text(form, "intent");
  const desireId = text(form, "desireId");
  const needDesire = (): Parsed | null => (isUuid(desireId) ? null : { ok: false, error: "That desire wasn't found." });

  switch (intent) {
    case "create": {
      const fields = parseNoteFields(form);
      if (!fields.ok) return fields;
      const { ok: _, ...rest } = fields;
      return { ok: true, value: { intent, ...rest, posX: optionalNumber(form, "posX"), posY: optionalNumber(form, "posY") } };
    }
    case "update": {
      const missing = needDesire();
      if (missing) return missing;
      const fields = parseNoteFields(form);
      if (!fields.ok) return fields;
      const { ok: _, ...rest } = fields;
      return { ok: true, value: { intent, desireId, ...rest } };
    }
    case "move": {
      const missing = needDesire();
      if (missing) return missing;
      const posX = optionalNumber(form, "posX");
      const posY = optionalNumber(form, "posY");
      if (posX === null || posY === null) return { ok: false, error: "That position isn't on the wall." };
      const clamped = clampPosition(posX, posY);
      return { ok: true, value: { intent, desireId, posX: clamped.x, posY: clamped.y } };
    }
    case "vote": {
      const missing = needDesire();
      if (missing) return missing;
      return { ok: true, value: { intent, desireId, on: text(form, "vote") !== "off" } };
    }
    case "archive": {
      const missing = needDesire();
      if (missing) return missing;
      return { ok: true, value: { intent, desireId } };
    }
    case "link": {
      const fromDesireId = text(form, "fromDesireId");
      const toDesireId = text(form, "toDesireId");
      if (!isUuid(fromDesireId) || !isUuid(toDesireId)) return { ok: false, error: "Choose two notes to link." };
      if (fromDesireId === toDesireId) return { ok: false, error: "A note can't link to itself." };
      return { ok: true, value: { intent, fromDesireId, toDesireId } };
    }
    case "unlink": {
      const linkId = text(form, "linkId");
      if (!isUuid(linkId)) return { ok: false, error: "That link wasn't found." };
      return { ok: true, value: { intent, linkId } };
    }
    case "comment": {
      const missing = needDesire();
      if (missing) return missing;
      const body = multiline(form, "body");
      if (!body) return { ok: false, error: "Write a comment first." };
      if (body.length > DESIRE_COMMENT_MAX) return { ok: false, error: `Keep comments under ${DESIRE_COMMENT_MAX} characters.` };
      return { ok: true, value: { intent, desireId, body } };
    }
    case "delete_comment": {
      const commentId = text(form, "commentId");
      if (!isUuid(commentId)) return { ok: false, error: "That comment wasn't found." };
      return { ok: true, value: { intent, commentId } };
    }
    default:
      return { ok: false, error: "Unknown Desire Wall action." };
  }
}
