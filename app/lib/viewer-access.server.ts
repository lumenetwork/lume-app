import type { Viewer, ViewerAccess } from "~/context";
import type { Db } from "~/lib/db.server";
import { nextOnboardingPath } from "~/lib/onboarding";
import { ADMIN_ROLE } from "~/lib/roles";
import { normalizeEmail } from "~/lib/validation";

export const VISITOR_ACCESS: ViewerAccess = {
  status: "visitor",
  isAdmin: false,
  circleIds: new Set(),
  hasUnclaimedArchive: false,
  nextWelcomePath: "/sign-in",
};

/**
 * Resolves the signed-in user's membership status, Admin flag, unclaimed `user_archive` match,
 * and next onboarding step in one query round-trip.
 */
export async function getViewerAccess(sql: Db, viewer: Viewer): Promise<ViewerAccess> {
  if (!viewer) return VISITOR_ACCESS;

  const email = normalizeEmail(viewer.email);
  const [profile] = await sql<{
    status: "pending" | "active" | "deactivated";
    profileCompletedAt: Date | null;
    introductionCompletedAt: Date | null;
    isAdmin: boolean;
  }[]>`
    select p.status,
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
    profileCompletedAt: profile?.profileCompletedAt ?? null,
    introductionCompletedAt: profile?.introductionCompletedAt ?? null,
  });

  return {
    status,
    isAdmin: status === "active" && Boolean(profile?.isAdmin),
    circleIds: new Set(),
    hasUnclaimedArchive,
    nextWelcomePath,
  };
}
