import type { Db } from "~/lib/db.server";
import { IMAGE_KEY } from "~/lib/media";

/** The key of an uploaded image a member may use as their own: one they uploaded, or shared with all members. Null for any other. */
export async function usableImageKey(sql: Db, userId: string, key: string | null): Promise<string | null> {
  if (!key || !IMAGE_KEY.test(key)) return null;
  const usable = await sql`
    select 1 from public.media_objects where r2_key = ${key} and (uploader_id = ${userId} or scope = 'members')
  `;
  return usable.length > 0 ? key : null;
}
