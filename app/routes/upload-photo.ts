import { data } from "react-router";

import { readImageUpload } from "~/lib/image-upload.server";
import { mediaUrl } from "~/lib/media";
import { requireActiveMember, signedIn } from "~/middleware/guards.server";
import type { Route } from "./+types/upload-photo";

export const middleware: Route.MiddlewareFunction[] = [requireActiveMember];

/**
 * Validates an uploaded PNG/JPEG/GIF/WebP file (size <= 5 MB, matching leading bytes), stores
 * it in R2 under a random UUID key, records `media_objects`, and returns `{ key, url }`.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const { services, sql, viewerId } = signedIn(context);
  const upload = await readImageUpload(request);
  if (!upload.ok) return data({ error: upload.error }, { status: upload.status });

  const key = `${crypto.randomUUID()}.${upload.ext}`;
  const bytes = new Uint8Array(await upload.file.arrayBuffer());

  await services.media.put(key, bytes, {
    httpMetadata: { contentType: upload.contentType },
    customMetadata: {
      filename: upload.file.name.slice(0, 200),
      uploadedBy: viewerId,
    },
  });

  await sql`
    insert into public.media_objects (
      r2_key, uploader_id, scope, filename, mime_type, byte_size
    )
    values (
      ${key}, ${viewerId}, 'members', ${upload.file.name.slice(0, 200)},
      ${upload.contentType}, ${bytes.byteLength}
    )
  `;

  return { key, url: mediaUrl(key) };
}
