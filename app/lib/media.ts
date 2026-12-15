/**
 * Uploaded media: allowed types, first-byte magic signatures, and scope-based read authorization.
 * SVG and HTML are intentionally excluded so browsers never execute active content on our origin.
 */

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const MEDIA_MAX_BYTES = 25 * 1024 * 1024;

export type MediaKind = "image" | "document" | "text" | "audio";

export const MEDIA_TYPES: Record<string, { type: string; kind: MediaKind }> = {
  png: { type: "image/png", kind: "image" },
  jpg: { type: "image/jpeg", kind: "image" },
  jpeg: { type: "image/jpeg", kind: "image" },
  gif: { type: "image/gif", kind: "image" },
  webp: { type: "image/webp", kind: "image" },
  pdf: { type: "application/pdf", kind: "document" },
  txt: { type: "text/plain; charset=utf-8", kind: "text" },
  csv: { type: "text/csv; charset=utf-8", kind: "text" },
  md: { type: "text/markdown; charset=utf-8", kind: "text" },
  vtt: { type: "text/vtt; charset=utf-8", kind: "text" },
  srt: { type: "application/x-subrip; charset=utf-8", kind: "text" },
  doc: { type: "application/msword", kind: "document" },
  docx: { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "document" },
  xls: { type: "application/vnd.ms-excel", kind: "document" },
  xlsx: { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "document" },
  ppt: { type: "application/vnd.ms-powerpoint", kind: "document" },
  pptx: { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", kind: "document" },
  mp3: { type: "audio/mpeg", kind: "audio" },
  m4a: { type: "audio/mp4", kind: "audio" },
};

export const IMAGE_ACCEPT = Object.entries(MEDIA_TYPES)
  .filter(([, meta]) => meta.kind === "image")
  .map(([ext]) => `.${ext}`)
  .join(",");

export const FILE_ACCEPT = Object.keys(MEDIA_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

/** Random UUID key plus extension, e.g. `3f2a…-….png`. */
export const MEDIA_KEY = /^[0-9a-f-]{36}\.([a-z0-9]{2,5})$/;
export const IMAGE_KEY = /^[0-9a-f-]{36}\.(png|jpg|jpeg|gif|webp)$/;

export function mediaUrl(key: string): string {
  return `/media/${key}`;
}

export function mediaKeyFromUrl(url: string): string | null {
  const match = /^\/media\/([^/?#]+)$/.exec(url);
  return match && MEDIA_KEY.test(match[1]!) ? match[1]! : null;
}

export function extensionOf(filename: string): string {
  return /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase() ?? "";
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.slice(start, end));
}

function startsWithBytes(bytes: Uint8Array, prefix: number[]): boolean {
  return bytes.length >= prefix.length && prefix.every((val, i) => bytes[i] === val);
}

const IMAGE_SIGNATURES: Record<string, (b: Uint8Array) => boolean> = {
  png: (b) => startsWithBytes(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (b) => startsWithBytes(b, [0xff, 0xd8, 0xff]),
  jpeg: (b) => startsWithBytes(b, [0xff, 0xd8, 0xff]),
  gif: (b) => b.length >= 6 && (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a"),
  webp: (b) => b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP",
};

const OOXML_SIG = [0x50, 0x4b, 0x03, 0x04];
const OLE2_SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const MEDIA_SIGNATURES: Record<string, (b: Uint8Array) => boolean> = {
  ...IMAGE_SIGNATURES,
  pdf: (b) => b.length >= 5 && ascii(b, 0, 5) === "%PDF-",
  docx: (b) => startsWithBytes(b, OOXML_SIG),
  xlsx: (b) => startsWithBytes(b, OOXML_SIG),
  pptx: (b) => startsWithBytes(b, OOXML_SIG),
  doc: (b) => startsWithBytes(b, OLE2_SIG),
  xls: (b) => startsWithBytes(b, OLE2_SIG),
  ppt: (b) => startsWithBytes(b, OLE2_SIG),
  mp3: (b) =>
    (b.length >= 3 && ascii(b, 0, 3) === "ID3") ||
    (b.length >= 2 && b[0] === 0xff && (b[1]! & 0xe0) === 0xe0),
  m4a: (b) => b.length >= 8 && ascii(b, 4, 8) === "ftyp",
  txt: (b) => !b.includes(0),
  csv: (b) => !b.includes(0),
  md: (b) => !b.includes(0),
  vtt: (b) => !b.includes(0),
  srt: (b) => !b.includes(0),
};

/** Whether a file's leading bytes match the image type its extension claims. */
export function looksLikeImage(ext: string, head: Uint8Array): boolean {
  return IMAGE_SIGNATURES[ext]?.(head) ?? false;
}

/** Whether a file's leading bytes match the allowed media type its extension claims. */
export function looksLikeMedia(ext: string, head: Uint8Array): boolean {
  return MEDIA_SIGNATURES[ext]?.(head) ?? false;
}

export type MediaScope = "public" | "members" | "circle" | "admin";

export type MediaAccessPrincipal = {
  status: "visitor" | "pending" | "active" | "deactivated";
  isAdmin: boolean;
  circleIds: ReadonlySet<string>;
};

export function canViewMediaObject(
  object: { scope: MediaScope; scopeRefId: string | null },
  principal: MediaAccessPrincipal,
): boolean {
  if (object.scope === "public") return true;
  if (principal.status !== "active") return false;
  if (principal.isAdmin) return true;
  if (object.scope === "members") return true;
  if (object.scope === "circle") {
    return object.scopeRefId !== null && principal.circleIds.has(object.scopeRefId);
  }
  return false;
}
