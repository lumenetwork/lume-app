import type { Db } from "~/lib/db.server";
import { arrivedLabel } from "~/lib/recent-arrivals";

export type RecentArrival = {
  id: string;
  displayName: string;
  avatarR2Key: string | null;
  location: string | null;
  shortBio: string | null;
  /** "Today", "3 days ago", or null once it's no longer recent. */
  arrived: string | null;
};

/**
 * The members who most recently finished the welcome steps, newest first, for the dashboard. An
 * account is active from the moment it's claimed or invited, but until those steps are done its
 * profile may be blank or hold old text the member hasn't reviewed. Members who turned off "show in
 * directory" are left out for everyone, themselves included.
 */
export async function listRecentArrivals(sql: Db, zone: string, limit = 6): Promise<RecentArrival[]> {
  // An applicant's application did the steps for them, so they arrive when they're approved.
  const arrivedAt = sql`coalesce(p.onboarding_completed_at, greatest(p.introduction_completed_at, p.joined_at))`;
  const rows = await sql<(Omit<RecentArrival, "arrived"> & { arrivedAt: Date })[]>`
    select p.id,
           coalesce(nullif(p.display_name, ''), nullif(trim(p.first_name || ' ' || p.last_name), ''), 'Member') as "displayName",
           p.avatar_r2_key as "avatarR2Key",
           nullif(p.location, '') as location,
           nullif(p.short_bio, '') as "shortBio",
           ${arrivedAt} as "arrivedAt"
    from public.profiles p
    left join public.member_preferences mp on mp.profile_id = p.id
    where p.status = 'active'
      and p.profile_completed_at is not null
      and p.introduction_completed_at is not null
      and coalesce(mp.show_in_directory, true)
    order by ${arrivedAt} desc, p.id
    limit ${limit}
  `;
  const now = new Date();
  return rows.map(({ arrivedAt, ...member }) => ({
    ...member,
    arrived: arrivedLabel(arrivedAt, now, zone),
  }));
}
