import type { Db } from "~/lib/db.server";

/**
 * Gives a member who's just been activated what every way in grants: default preferences and, unless
 * they've had a term before, a complimentary first year.
 */
export async function grantMembership(tx: Db, profileId: string): Promise<void> {
  await tx`
    insert into public.member_preferences (profile_id)
    values (${profileId})
    on conflict (profile_id) do nothing
  `;
  await tx`
    insert into public.membership_periods (profile_id, ends_at, kind)
    select ${profileId}, now() + interval '1 year', 'complimentary_relaunch'
    where not exists (select 1 from public.membership_periods where profile_id = ${profileId})
  `;
}
