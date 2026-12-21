import type { ReviewInput } from "~/lib/applications";
import type { Db } from "~/lib/db.server";

export type PendingApplication = {
  id: string;
  profileId: string;
  email: string;
  displayName: string;
  location: string;
  countryCode: string;
  introduction: string;
  referralNote: string | null;
  submittedAt: string;
};

export type ReviewedApplication = {
  id: string;
  email: string;
  displayName: string;
  status: "approved" | "declined";
  reviewedAt: string | null;
  reviewerName: string | null;
  reviewNote: string | null;
};

const isoDate = (value: Date | null) => (value ? new Date(value).toISOString().slice(0, 10) : null);

/** Applications waiting for review, oldest first, so the longest wait is handled first. */
export async function listPendingApplications(sql: Db): Promise<PendingApplication[]> {
  const rows = await sql<(Omit<PendingApplication, "submittedAt"> & { submittedAt: Date })[]>`
    select a.id,
           a.profile_id as "profileId",
           p.email,
           coalesce(nullif(p.display_name, ''), p.email) as "displayName",
           a.location,
           a.country_code as "countryCode",
           a.introduction,
           a.referral_note as "referralNote",
           a.created_at as "submittedAt"
    from public.applications a
    join public.profiles p on p.id = a.profile_id
    where a.status = 'pending'
    order by a.created_at asc
  `;
  return rows.map((r) => ({ ...r, submittedAt: isoDate(r.submittedAt)! }));
}

export async function listRecentlyReviewedApplications(sql: Db, limit = 20): Promise<ReviewedApplication[]> {
  const rows = await sql<(Omit<ReviewedApplication, "reviewedAt"> & { reviewedAt: Date | null })[]>`
    select a.id,
           p.email,
           coalesce(nullif(p.display_name, ''), p.email) as "displayName",
           a.status,
           a.reviewed_at as "reviewedAt",
           nullif(r.display_name, '') as "reviewerName",
           a.review_note as "reviewNote"
    from public.applications a
    join public.profiles p on p.id = a.profile_id
    left join public.profiles r on r.id = a.reviewed_by
    where a.status <> 'pending'
    order by a.reviewed_at desc nulls last
    limit ${limit}
  `;
  return rows.map((r) => ({ ...r, reviewedAt: isoDate(r.reviewedAt) }));
}

export type AdminCounts = {
  pendingApplications: number;
  activeMembers: number;
  activatedLast30Days: number;
};

/**
 * The admin dashboard's counts. An account's activation is the start of its first membership term,
 * which claiming, redeeming an invite and approval all grant. `profiles.joined_at` is when the
 * member first joined Lume, often years earlier for one who claimed an archive record.
 */
export async function getAdminCounts(sql: Db): Promise<AdminCounts> {
  const [row] = await sql<AdminCounts[]>`
    select
      (select count(*)::int from public.applications where status = 'pending') as "pendingApplications",
      (select count(*)::int from public.profiles where status = 'active') as "activeMembers",
      (select count(*)::int from public.profiles p
        where p.status = 'active'
          and (select min(mp.starts_at) from public.membership_periods mp where mp.profile_id = p.id)
              > now() - interval '30 days') as "activatedLast30Days"
  `;
  return row!;
}

export type ReviewResult =
  | { ok: true; decision: ReviewInput["decision"]; applicant: { email: string; firstName: string; displayName: string } }
  | { ok: false; problem: string };

/**
 * Approves or declines a pending application in one transaction. Approving activates the
 * applicant's profile as `admin_approved` and grants what the invite and claim paths grant:
 * default member preferences and a 1-year complimentary relaunch term. Declining leaves the
 * profile pending, so the applicant stays out of the members' app.
 */
export async function reviewApplication(
  sql: Db,
  input: ReviewInput & { reviewerId: string },
): Promise<ReviewResult> {
  return sql.begin(async (begun) => {
    const tx = begun as unknown as Db;
    const [app] = await tx<{
      status: string;
      profileId: string;
      profileStatus: string;
      email: string;
      firstName: string;
      displayName: string;
    }[]>`
      select a.status,
             a.profile_id as "profileId",
             p.status as "profileStatus",
             p.email,
             p.first_name as "firstName",
             coalesce(nullif(p.display_name, ''), p.email) as "displayName"
      from public.applications a
      join public.profiles p on p.id = a.profile_id
      where a.id = ${input.applicationId}
      for update
    `;
    if (!app) return { ok: false as const, problem: "That application no longer exists." };
    if (app.status !== "pending") {
      return { ok: false as const, problem: `${app.displayName}'s application was already ${app.status}.` };
    }
    if (input.decision === "approved" && app.profileStatus === "deactivated") {
      return { ok: false as const, problem: `${app.displayName}'s account is deactivated, so it can't be approved.` };
    }

    await tx`
      update public.applications
      set status = ${input.decision},
          reviewed_by = ${input.reviewerId},
          reviewed_at = now(),
          review_note = ${input.note}
      where id = ${input.applicationId}
    `;

    if (input.decision === "approved") {
      await tx`
        update public.profiles
        set status = 'active',
            activation_source = coalesce(activation_source, 'admin_approved'),
            joined_at = coalesce(joined_at, now()),
            updated_at = now()
        where id = ${app.profileId}
      `;
      await tx`
        insert into public.member_preferences (profile_id)
        values (${app.profileId})
        on conflict (profile_id) do nothing
      `;
      await tx`
        insert into public.membership_periods (profile_id, ends_at, kind)
        select ${app.profileId}, now() + interval '1 year', 'complimentary_relaunch'
        where not exists (
          select 1 from public.membership_periods where profile_id = ${app.profileId}
        )
      `;
    }

    return {
      ok: true as const,
      decision: input.decision,
      applicant: { email: app.email, firstName: app.firstName, displayName: app.displayName },
    };
  }) as Promise<ReviewResult>;
}

/** The viewer's own application status, for `/pending` to tell a declined applicant so. */
export async function getOwnApplicationStatus(sql: Db, profileId: string): Promise<string | null> {
  const [row] = await sql<{ status: string }[]>`
    select status from public.applications where profile_id = ${profileId}
  `;
  return row?.status ?? null;
}
