import type { Db } from "~/lib/db.server";
import { canViewMediaObject, IMAGE_KEY, type MediaAccessPrincipal, type MediaScope } from "~/lib/media";
import { normalizeEmail } from "~/lib/validation";

/** The key of an uploaded image a member may use as their own: one they uploaded, or shared with all members. Null for any other. */
export async function usableImageKey(sql: Db, userId: string, key: string | null): Promise<string | null> {
  if (!key || !IMAGE_KEY.test(key)) return null;
  const usable = await sql`
    select 1 from public.media_objects where r2_key = ${key} and (uploader_id = ${userId} or scope = 'members')
  `;
  return usable.length > 0 ? key : null;
}

/** Records an image a member uploaded, which every member may then see. */
export async function recordUploadedImage(
  sql: Db,
  image: { key: string; uploaderId: string; filename: string; contentType: string; byteSize: number },
): Promise<void> {
  await sql`
    insert into public.media_objects (r2_key, uploader_id, scope, filename, mime_type, byte_size)
    values (${image.key}, ${image.uploaderId}, 'members', ${image.filename}, ${image.contentType}, ${image.byteSize})
  `;
}

/**
 * An uploaded file the viewer may see, or null: it doesn't exist, or isn't for them. A returning member
 * may also see the photo on the archive record their email is about to claim.
 */
export async function findViewableMedia(
  sql: Db,
  key: string,
  viewer: { access: MediaAccessPrincipal; email: string | null },
): Promise<{ scope: MediaScope; filename: string } | null> {
  const [media] = await sql<{ scope: MediaScope; scopeRefId: string | null; filename: string }[]>`
    select scope, scope_ref_id as "scopeRefId", filename from public.media_objects where r2_key = ${key}
  `;
  if (!media) return null;
  if (canViewMediaObject(media, viewer.access)) return media;
  if (media.scope !== "members") return null;

  const own = await sql`
    select 1 from public.user_archive
    where email = ${normalizeEmail(viewer.email)} and claimed_by_user_id is null and avatar_r2_key = ${key}
  `;
  return own.length > 0 ? media : null;
}
