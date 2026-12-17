/**
 * Multipart upload readers for images (5 MB cap) and general media/documents (25 MB cap).
 * Verifies extension allowlist, size bounds, and leading bytes before touching R2.
 */
import {
  extensionOf,
  looksLikeImage,
  looksLikeMedia,
  MEDIA_MAX_BYTES,
  MEDIA_TYPES,
  PHOTO_MAX_BYTES,
} from "~/lib/media";

export type MediaUpload =
  | { ok: true; file: File; ext: string; contentType: string }
  | { ok: false; error: string; status: number };

async function readUpload(
  request: Request,
  {
    imagesOnly,
    maxBytes,
    tooLargeMessage,
  }: { imagesOnly: boolean; maxBytes: number; tooLargeMessage: string },
): Promise<MediaUpload> {
  if (request.method !== "POST") {
    return { ok: false, error: "Use POST to upload a file.", status: 405 };
  }
  const length = Number(request.headers.get("Content-Length") ?? 0);
  if (length > maxBytes + 64 * 1024) {
    return { ok: false, error: tooLargeMessage, status: 413 };
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Choose a file to upload.", status: 400 };
  }
  const ext = extensionOf(file.name);
  const kind = MEDIA_TYPES[ext];
  if (!kind || (imagesOnly && kind.kind !== "image")) {
    return {
      ok: false,
      error: imagesOnly ? "Use a PNG, JPEG, GIF or WebP image." : "That file type isn't supported.",
      status: 400,
    };
  }
  if (file.size > maxBytes) {
    return { ok: false, error: tooLargeMessage, status: 413 };
  }
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const validBytes = imagesOnly ? looksLikeImage(ext, head) : looksLikeMedia(ext, head);
  if (!validBytes) {
    return {
      ok: false,
      error: "That file doesn't match the type its name claims. Try another.",
      status: 400,
    };
  }
  return { ok: true, file, ext, contentType: kind.type };
}

export function readImageUpload(request: Request): Promise<MediaUpload> {
  return readUpload(request, {
    imagesOnly: true,
    maxBytes: PHOTO_MAX_BYTES,
    tooLargeMessage: "Pictures can be up to 5 MB.",
  });
}

export function readMediaUpload(request: Request): Promise<MediaUpload> {
  return readUpload(request, {
    imagesOnly: false,
    maxBytes: MEDIA_MAX_BYTES,
    tooLargeMessage: "Files can be up to 25 MB.",
  });
}
