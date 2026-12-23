import type { Db } from "~/lib/db.server";

/** What the dashboard's welcome panel says about the member. */
export async function getDashboardMember(sql: Db, profileId: string) {
  const [member] = await sql<{
    displayName: string;
    firstName: string;
    location: string | null;
    activationSource: string | null;
    joinedAt: Date | null;
    /** They claimed an archive record. */
    returning: boolean;
    membershipEndsAt: Date | null;
  }[]>`
    select p.display_name as "displayName",
           p.first_name as "firstName",
           p.location,
           p.activation_source as "activationSource",
           p.joined_at as "joinedAt",
           exists (select 1 from public.user_archive where claimed_by_user_id = p.id) as returning,
           (select max(ends_at) from public.membership_periods where profile_id = p.id) as "membershipEndsAt"
    from public.profiles p
    where p.id = ${profileId}
  `;
  return member!;
}
