import { claimArchiveForUser } from "~/lib/archive-claim.server";
import type { RecordAuthEvent } from "~/lib/auth-events.server";
import type { Db } from "~/lib/db.server";
import { oneYearFrom } from "~/lib/membership.server";
import { normalizeEmail } from "~/lib/validation";
import { getViewerAccess } from "~/lib/viewer-access.server";

/**
 * Determines where a freshly verified Supabase auth user should be redirected:
 * 1. Unclaimed `user_archive` email match -> claim it (`claimArchiveForUser`) -> the welcome steps
 * 2. Active invite code -> atomically redeem, activate, grant 1-year complimentary term -> the welcome steps
 * 3. Pending cold application draft, unless already active -> consume draft into `applications` -> `/pending`
 * 4. Existing profile -> `nextOnboardingPath`
 * 5. An email Lume doesn’t know -> `/unrecognized-email`, to try another or apply
 */
export async function resolvePostSignIn(
  sql: Db,
  authUser: { id: string; email?: string | null; user_metadata?: Record<string, unknown> },
  options: {
    inviteCode?: string | null;
    notifyAdminOnApplication?: (applicantName: string, applicantEmail: string) => Promise<void>;
    record?: RecordAuthEvent;
  } = {},
): Promise<string> {
  const email = normalizeEmail(authUser.email);
  if (!email) return "/sign-in?error=email";

  const existing = await getViewerAccess(sql, { userId: authUser.id, email });
  if (existing.status === "deactivated") return "/deactivated";

  if (existing.hasUnclaimedArchive) {
    const { claimed } = await claimArchiveForUser(sql, { userId: authUser.id, email });
    await options.record?.({
      kind: "claim",
      outcome: claimed ? "succeeded" : "failed",
      email,
      userId: authUser.id,
      detail: claimed ? null : "not_claimable",
    });
    const after = await getViewerAccess(sql, { userId: authUser.id, email });
    return after.nextWelcomePath;
  }

  const meta = authUser.user_metadata ?? {};
  const metaFirst = typeof meta.given_name === "string" ? meta.given_name.trim() : "";
  const metaLast = typeof meta.family_name === "string" ? meta.family_name.trim() : "";

  if (options.inviteCode) {
    const redeemed = await sql.begin(async (tx) => {
      const [invite] = await tx<{ id: string; createdBy: string; inviterStrength: number | null }[]>`
        select id, created_by as "createdBy", inviter_strength as "inviterStrength"
        from public.invites
        where code = ${options.inviteCode!}
          and created_by is not null
          and redeemed_at is null
          and revoked_at is null
          and expires_at > now()
        for update
      `;
      if (!invite) return false;

      const displayName = [metaFirst, metaLast].filter(Boolean).join(" ");
      await tx`
        insert into public.profiles (
          id, email, first_name, last_name, display_name, status, activation_source, joined_at
        )
        values (
          ${authUser.id}, ${email}, ${metaFirst}, ${metaLast}, ${displayName}, 'active', 'member_invite', now()
        )
        on conflict (id) do update
        set status = case when public.profiles.status = 'deactivated' then 'deactivated' else 'active' end,
            activation_source = coalesce(public.profiles.activation_source, 'member_invite'),
            joined_at = coalesce(public.profiles.joined_at, now()),
            updated_at = now()
      `;
      await tx`
        insert into public.member_preferences (profile_id)
        values (${authUser.id})
        on conflict (profile_id) do nothing
      `;
      await tx`
        insert into public.membership_periods (profile_id, ends_at, kind)
        values (${authUser.id}, ${oneYearFrom()}, 'complimentary_relaunch')
      `;
      await tx`
        update public.invites
        set redeemed_by = ${authUser.id},
            redeemed_at = now()
        where id = ${invite.id}
      `;
      if (
        invite.inviterStrength &&
        invite.inviterStrength >= 1 &&
        invite.inviterStrength <= 4 &&
        invite.createdBy !== authUser.id
      ) {
        await tx`
          insert into public.connections (
            source_profile_id, target_profile_id, strength, reason, origin
          )
          values (
            ${invite.createdBy}, ${authUser.id}, ${invite.inviterStrength},
            'Invited to Lume Network', 'invite'
          )
          on conflict do nothing
        `;
      }
      return true;
    });
    if (redeemed) return "/welcome";
  }

  // An active member's draft isn't an application: a returning member's draft only prefills
  // their welcome steps (`getSignUpDraft`).
  const submittedDraft = existing.status === "active" ? null : await sql.begin(async (tx) => {
    const [draft] = await tx<{
      firstName: string;
      lastName: string;
      location: string;
      countryCode: string;
      introduction: string;
      referralNote: string | null;
    }[]>`
      delete from public.application_drafts
      where email = ${email} and expires_at > now()
      returning first_name as "firstName",
                last_name as "lastName",
                location,
                country_code as "countryCode",
                introduction,
                referral_note as "referralNote"
    `;
    if (!draft) return null;

    const displayName = `${draft.firstName} ${draft.lastName}`.trim();
    await tx`
      insert into public.profiles (
        id, email, first_name, last_name, display_name, location, country_code,
        introduction, status, profile_completed_at, introduction_completed_at
      )
      values (
        ${authUser.id}, ${email}, ${draft.firstName}, ${draft.lastName}, ${displayName},
        ${draft.location}, ${draft.countryCode}, ${draft.introduction}, 'pending', now(), now()
      )
      on conflict (id) do update
      set first_name = excluded.first_name,
          last_name = excluded.last_name,
          display_name = excluded.display_name,
          location = excluded.location,
          country_code = excluded.country_code,
          introduction = excluded.introduction,
          updated_at = now()
    `;
    await tx`
      insert into public.applications (
        profile_id, introduction, location, country_code, referral_note, status
      )
      values (
        ${authUser.id}, ${draft.introduction}, ${draft.location}, ${draft.countryCode},
        ${draft.referralNote}, 'pending'
      )
      on conflict (profile_id) do nothing
    `;
    return { displayName, email };
  });

  if (submittedDraft) {
    if (options.notifyAdminOnApplication) {
      await options.notifyAdminOnApplication(submittedDraft.displayName, submittedDraft.email);
    }
    return "/pending";
  }

  const [hasProfile] = await sql<{ id: string }[]>`
    select id from public.profiles where id = ${authUser.id} limit 1
  `;
  if (!hasProfile) return "/unrecognized-email";

  return existing.nextWelcomePath;
}
