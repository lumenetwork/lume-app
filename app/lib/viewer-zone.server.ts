import type { Db } from "~/lib/db.server";
import { FALLBACK_ZONE, ZONE_COOKIE } from "~/lib/viewer-zone";
import { currentZoneName, isValidTimeZone } from "~/lib/zoned-time";

export type ViewerZone = { zone: string; source: "profile" | "browser" | "fallback" };

/**
 * The time zone to show a member's times in (CAL-1): the one saved on their profile; else their
 * browser's, from the cookie; else the fallback. It goes by its current name, as events' zones do.
 */
export async function getViewerZone(sql: Db, userId: string, cookieHeader: string | null): Promise<ViewerZone> {
  const [profile] = await sql<{ timeZone: string | null }[]>`
    select time_zone as "timeZone" from public.profiles where id = ${userId}
  `;
  if (profile?.timeZone && isValidTimeZone(profile.timeZone)) return { zone: currentZoneName(profile.timeZone), source: "profile" };

  const fromCookie = cookieHeader
    ?.split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === ZONE_COOKIE)?.[1];
  let zone: string | null = null;
  try {
    zone = fromCookie ? decodeURIComponent(fromCookie) : null;
  } catch {
    zone = null;
  }
  if (zone && isValidTimeZone(zone)) return { zone: currentZoneName(zone), source: "browser" };

  return { zone: FALLBACK_ZONE, source: "fallback" };
}
