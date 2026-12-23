/** The welcome steps every new member goes through: their profile, then an introduction. */
import type { Db } from "~/lib/db.server";
import { fullName } from "~/lib/names";
import type { WelcomeIntro, WelcomeProfile } from "~/lib/onboarding";
import { addOrganizationByName } from "~/lib/organizations.server";
import { deleteSignUpDraft } from "~/lib/sign-up-drafts.server";

/** What a member's profile already says, to fill the steps in with. */
export async function getWelcomeProfile(sql: Db, profileId: string) {
  const [profile] = await sql<{
    firstName: string;
    lastName: string;
    location: string | null;
    countryCode: string | null;
    timeZone: string | null;
    shortBio: string | null;
    introduction: string | null;
    activationSource: string | null;
  }[]>`
    select first_name as "firstName",
           last_name as "lastName",
           location,
           country_code as "countryCode",
           time_zone as "timeZone",
           short_bio as "shortBio",
           introduction,
           activation_source as "activationSource"
    from public.profiles
    where id = ${profileId}
  `;
  return profile!;
}

/** Completes the profile step, listing `organization` on the profile when one is given. */
export async function saveWelcomeProfile(
  sql: Db,
  profileId: string,
  profile: WelcomeProfile,
  organization: string | null,
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`
      update public.profiles
      set first_name = ${profile.firstName},
          last_name = ${profile.lastName},
          display_name = ${fullName(profile)},
          location = ${profile.location},
          country_code = ${profile.countryCode},
          time_zone = ${profile.timeZone},
          profile_completed_at = coalesce(profile_completed_at, now()),
          updated_at = now()
      where id = ${profileId}
    `;
    if (organization) await addOrganizationByName(tx, profileId, organization);
  });
}

/** Completes the introduction step, the last one. The sign-up draft that filled the steps in has done its job. */
export async function saveWelcomeIntroduction(
  sql: Db,
  member: { profileId: string; email: string | null },
  { shortBio, introduction }: WelcomeIntro,
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`
      update public.profiles
      set short_bio = ${shortBio},
          introduction = ${introduction},
          introduction_completed_at = coalesce(introduction_completed_at, now()),
          onboarding_completed_at = coalesce(onboarding_completed_at, now()),
          updated_at = now()
      where id = ${member.profileId}
    `;
    await deleteSignUpDraft(tx, member.email);
  });
}
