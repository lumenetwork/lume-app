import { data, redirect } from "react-router";

import type { Viewer, ViewerAccess } from "~/context";
import type { Db } from "~/lib/db.server";
import { authErrorDetail, type RecordAuthEvent } from "~/lib/auth-events.server";
import { EMAIL_LINK_TYPE } from "~/lib/email-link";
import { readInviteCookie } from "~/lib/invites.server";
import { transferArchiveOwnership } from "~/lib/legacy-import.server";
import { nextOnboardingPath } from "~/lib/onboarding";
import { ADMIN_ROLE } from "~/lib/roles";
import type { SupabaseClient } from "~/lib/supabase.server";
import { normalizeEmail } from "~/lib/validation";

export const VISITOR_ACCESS: ViewerAccess = {
  status: "visitor",
  isAdmin: false,
  circleIds: new Set(),
  hasUnclaimedArchive: false,
  nextWelcomePath: "/sign-in",
};

function oneYearFrom(date = new Date()): Date {
  const next = new Date(date);
  next.setUTCFullYear(next.getUTCFullYear() + 1);
  return next;
}

/**
 * Resolves the signed-in user's membership status, Admin flag, unclaimed `user_archive` match,
 * and next onboarding step in one query round-trip.
 */
export async function getViewerAccess(sql: Db, viewer: Viewer): Promise<ViewerAccess> {
  if (!viewer) return VISITOR_ACCESS;

  const email = normalizeEmail(viewer.email);
  const [profile] = await sql<{
    status: "pending" | "active" | "deactivated";
    agreementsAcceptedAt: Date | null;
    profileCompletedAt: Date | null;
    introductionCompletedAt: Date | null;
    isAdmin: boolean;
  }[]>`
    select p.status,
           p.agreements_accepted_at as "agreementsAcceptedAt",
           p.profile_completed_at as "profileCompletedAt",
           p.introduction_completed_at as "introductionCompletedAt",
           exists(
             select 1 from public.user_roles ur
             where ur.profile_id = p.id and ur.role_key = ${ADMIN_ROLE}
           ) as "isAdmin"
    from public.profiles p
    where p.id = ${viewer.userId}
    limit 1
  `;

  const [archiveMatch] = email
    ? await sql<{ id: string }[]>`
        select id
        from public.user_archive
        where email = ${email}
          and claimed_by_user_id is null
        limit 1
      `
    : [];

  const status = profile?.status ?? "pending";
  const hasUnclaimedArchive = Boolean(archiveMatch) && status !== "deactivated";

  const nextWelcomePath = nextOnboardingPath({
    status,
    hasUnclaimedArchive,
    agreementsAcceptedAt: profile?.agreementsAcceptedAt ? new Date(profile.agreementsAcceptedAt) : null,
    profileCompletedAt: profile?.profileCompletedAt ? new Date(profile.profileCompletedAt) : null,
    introductionCompletedAt: profile?.introductionCompletedAt ? new Date(profile.introductionCompletedAt) : null,
  });

  return {
    status,
    isAdmin: status === "active" && Boolean(profile?.isAdmin),
    circleIds: new Set(),
    hasUnclaimedArchive,
    nextWelcomePath,
  };
}

/**
 * Starts Magic Link, 6-digit OTP verification, or Google OAuth sign-in. Where the member goes
 * afterwards isn't passed along: `resolvePostSignIn` works it out from who they are. Records each
 * sign-in email sent or refused and each 6-digit code tried in `auth_events`; Google's outcome is
 * recorded where it lands, at `/auth/callback`.
 */
export async function startSignInOrOtp(
  request: Request,
  form: FormData,
  supabase: SupabaseClient | null,
  record: RecordAuthEvent,
) {
  if (!supabase) {
    return data(
      { error: "Sign-in is not configured yet on this environment.", sentTo: null },
      { status: 503 },
    );
  }

  const callbackUrl = new URL("/auth/callback", request.url);

  const intent = String(form.get("intent") ?? "email");

  if (intent === "google") {
    const result = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl.toString() },
    });
    if (result.error || !result.data.url) {
      return data(
        { error: "Google sign-in isn't available right now.", sentTo: null },
        { status: 503 },
      );
    }
    throw redirect(result.data.url);
  }

  const email = normalizeEmail(form.get("email"));
  if (!email) {
    return data({ error: "Enter a valid email address.", sentTo: null }, { status: 400 });
  }

  if (intent === "verify_otp") {
    const token = String(form.get("token") ?? "").trim();
    if (!/^\d{6}$/.test(token)) {
      await record({ kind: "sign_in", method: "email_code", outcome: "failed", email, detail: "malformed_code" });
      return data(
        { error: "Enter the 6-digit code from your email.", sentTo: email },
        { status: 400 },
      );
    }
    const { data: verified, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: "email",
    });
    if (error || !verified.user) {
      await record({
        kind: "sign_in",
        method: "email_code",
        outcome: "failed",
        email,
        detail: authErrorDetail(error) ?? "no_user",
      });
      return data(
        { error: "That code didn't match or expired. Request a new link and try again.", sentTo: email },
        { status: 400 },
      );
    }
    await record({ kind: "sign_in", method: "email_code", outcome: "succeeded", email, userId: verified.user.id });
    return { verifiedUser: verified.user };
  }

  // The email template appends `&token_hash=…` to this URL, so it always carries a query string
  // (supabase/templates/sign-in.html). A pending invite rides in the link too, so it's redeemed
  // in whichever browser opens it, not only the one holding the invite cookie.
  const emailRedirect = new URL(callbackUrl);
  emailRedirect.searchParams.set("type", EMAIL_LINK_TYPE);
  const inviteCode = readInviteCookie(request);
  if (inviteCode) emailRedirect.searchParams.set("invite", inviteCode);
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: emailRedirect.toString() },
  });
  await record({
    kind: "link_requested",
    outcome: error ? "failed" : "succeeded",
    email,
    detail: authErrorDetail(error),
  });
  if (error) {
    return data(
      { error: "We couldn't send the sign-in email. Wait a moment and try again.", sentTo: null },
      { status: 502 },
    );
  }
  return data({ error: null, sentTo: email });
}

export type UnclaimedArchiveProfile = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string;
  bio: string | null;
  location: string | null;
  countryCode: string | null;
  avatarR2Key: string | null;
  legacyJoinedAt: Date | null;
};

export async function getUnclaimedArchiveByEmail(
  sql: Db,
  rawEmail: string | null,
): Promise<UnclaimedArchiveProfile | null> {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;

  const [row] = await sql<{
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    displayName: string;
    bio: string | null;
    location: string | null;
    countryCode: string | null;
    avatarR2Key: string | null;
    legacyJoinedAt: Date | null;
  }[]>`
    select id,
           email,
           first_name as "firstName",
           last_name as "lastName",
           display_name as "displayName",
           bio,
           location,
           country_code as "countryCode",
           avatar_r2_key as "avatarR2Key",
           legacy_joined_at as "legacyJoinedAt"
    from public.user_archive
    where email = ${email}
      and claimed_by_user_id is null
    limit 1
  `;
  if (!row) return null;

  const parts = row.displayName.trim().split(/\s+/);
  return {
    id: row.id,
    email: row.email,
    firstName: row.firstName || parts[0] || "",
    lastName: row.lastName || (parts.length > 1 ? parts.slice(1).join(" ") : ""),
    displayName: row.displayName,
    bio: row.bio,
    location: row.location,
    countryCode: row.countryCode,
    avatarR2Key: row.avatarR2Key,
    legacyJoinedAt: row.legacyJoinedAt ? new Date(row.legacyJoinedAt) : null,
  };
}

/**
 * Determines where a freshly verified Supabase auth user should be redirected:
 * 1. Unclaimed `user_archive` email match -> claim it (`claimArchiveForUser`) -> the welcome steps
 * 2. Active invite code -> atomically redeem, activate, grant 1-year complimentary term -> `/welcome/agreements`
 * 3. Pending cold application draft -> consume draft into `applications` -> `/pending`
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
    const redeemed = await sql.begin(async (begun) => {
      const tx = begun as unknown as Db;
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
          id, email, first_name, last_name, display_name, status, activation_source
        )
        values (
          ${authUser.id}, ${email}, ${metaFirst}, ${metaLast}, ${displayName}, 'active', 'member_invite'
        )
        on conflict (id) do update
        set status = case when public.profiles.status = 'deactivated' then 'deactivated' else 'active' end,
            activation_source = coalesce(public.profiles.activation_source, 'member_invite'),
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
    if (redeemed) return "/welcome/agreements";
  }

  const submittedDraft = await sql.begin(async (begun) => {
    const tx = begun as unknown as Db;
    const [draft] = await tx<{
      firstName: string;
      lastName: string;
      location: string;
      countryCode: string;
      introduction: string;
      referralNote: string | null;
      agreementsAcceptedAt: Date;
    }[]>`
      delete from public.application_drafts
      where email = ${email} and expires_at > now()
      returning first_name as "firstName",
                last_name as "lastName",
                location,
                country_code as "countryCode",
                introduction,
                referral_note as "referralNote",
                agreements_accepted_at as "agreementsAcceptedAt"
    `;
    if (!draft) return null;

    const displayName = `${draft.firstName} ${draft.lastName}`.trim();
    await tx`
      insert into public.profiles (
        id, email, first_name, last_name, display_name, location, country_code,
        introduction, status, agreements_accepted_at, profile_completed_at, introduction_completed_at
      )
      values (
        ${authUser.id}, ${email}, ${draft.firstName}, ${draft.lastName}, ${displayName},
        ${draft.location}, ${draft.countryCode}, ${draft.introduction}, 'pending',
        ${draft.agreementsAcceptedAt}, now(), now()
      )
      on conflict (id) do update
      set first_name = excluded.first_name,
          last_name = excluded.last_name,
          display_name = excluded.display_name,
          location = excluded.location,
          country_code = excluded.country_code,
          introduction = excluded.introduction,
          agreements_accepted_at = coalesce(public.profiles.agreements_accepted_at, excluded.agreements_accepted_at),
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

/**
 * Claims the unclaimed `user_archive` record matching a verified sign-in's email, in one
 * transaction. The sign-in proved the member owns the email, which is all claiming ever checked.
 *
 * The archive's name, photo, bio and location fill the profile's empty fields, so the welcome
 * steps open prefilled; a member who already has a profile keeps what they wrote. The profile
 * turns active, as `archive_claim` unless it was already activated another way, and gets default
 * preferences and, unless it has one, a 1-year complimentary relaunch term. A still-pending
 * application is approved, since the claim activated the member. The archive's connections,
 * posts, events and resources move to the profile.
 *
 * A deactivated account isn't claimed for; `claimed: false` also means no unclaimed record matched.
 */
export async function claimArchiveForUser(
  sql: Db,
  viewer: { userId: string; email: string | null },
): Promise<{ claimed: boolean }> {
  const email = normalizeEmail(viewer.email);
  if (!email) return { claimed: false };

  return sql.begin(async (begun) => {
    const tx = begun as unknown as Db;
    const [archive] = await tx<{
      id: string;
      firstName: string | null;
      lastName: string | null;
      displayName: string;
      avatarR2Key: string | null;
      bio: string | null;
      location: string | null;
      countryCode: string | null;
    }[]>`
      select id,
             first_name as "firstName",
             last_name as "lastName",
             display_name as "displayName",
             avatar_r2_key as "avatarR2Key",
             bio,
             location,
             country_code as "countryCode"
      from public.user_archive
      where email = ${email} and claimed_by_user_id is null
      for update
    `;
    if (!archive) return { claimed: false };

    const [current] = await tx<{ status: string }[]>`
      select status from public.profiles where id = ${viewer.userId} for update
    `;
    if (current?.status === "deactivated") return { claimed: false };

    const parts = archive.displayName.trim().split(/\s+/);
    const firstName = archive.firstName || parts[0] || "";
    const lastName = archive.lastName || (parts.length > 1 ? parts.slice(1).join(" ") : "");
    const bio = archive.bio?.trim() || null;
    // The Directory card's short bio is 200 characters at most; the full bio becomes the
    // introduction the member reviews in the welcome steps.
    const shortBio = bio ? [...bio].slice(0, 200).join("") : null;

    await tx`
      insert into public.profiles (
        id, email, first_name, last_name, display_name, avatar_r2_key, short_bio, introduction,
        location, country_code, status, activation_source
      )
      values (
        ${viewer.userId}, ${email}, ${firstName}, ${lastName}, ${archive.displayName}, ${archive.avatarR2Key},
        ${shortBio}, ${bio}, ${archive.location}, ${archive.countryCode}, 'active', 'archive_claim'
      )
      on conflict (id) do update
      set first_name = coalesce(nullif(public.profiles.first_name, ''), excluded.first_name),
          last_name = coalesce(nullif(public.profiles.last_name, ''), excluded.last_name),
          display_name = coalesce(nullif(public.profiles.display_name, ''), excluded.display_name),
          avatar_r2_key = coalesce(public.profiles.avatar_r2_key, excluded.avatar_r2_key),
          short_bio = coalesce(nullif(public.profiles.short_bio, ''), excluded.short_bio),
          introduction = coalesce(nullif(public.profiles.introduction, ''), excluded.introduction),
          location = coalesce(nullif(public.profiles.location, ''), excluded.location),
          country_code = coalesce(public.profiles.country_code, excluded.country_code),
          status = 'active',
          activation_source = coalesce(public.profiles.activation_source, 'archive_claim'),
          updated_at = now()
    `;
    await tx`
      insert into public.member_preferences (profile_id)
      values (${viewer.userId})
      on conflict (profile_id) do nothing
    `;
    await tx`
      insert into public.membership_periods (profile_id, ends_at, kind)
      select ${viewer.userId}, ${oneYearFrom()}, 'complimentary_relaunch'
      where not exists (select 1 from public.membership_periods where profile_id = ${viewer.userId})
    `;
    await tx`
      update public.applications
      set status = 'approved',
          reviewed_at = now(),
          review_note = 'Approved by claiming an archive record'
      where profile_id = ${viewer.userId} and status = 'pending'
    `;
    await tx`
      update public.user_archive
      set claimed_by_user_id = ${viewer.userId},
          claimed_at = now()
      where id = ${archive.id}
    `;
    await transferArchiveOwnership(tx, archive.id, viewer.userId);
    return { claimed: true };
  }) as Promise<{ claimed: boolean }>;
}
