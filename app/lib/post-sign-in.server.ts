import { claimArchiveForUser } from "~/lib/archive-claim.server";
import type { RecordAuthEvent } from "~/lib/auth-events.server";
import type { Db } from "~/lib/db.server";
import { redeemInvite } from "~/lib/invites.server";
import { submitSignUpDraft } from "~/lib/sign-up-drafts.server";
import { normalizeEmail } from "~/lib/validation";
import { getViewerAccess } from "~/lib/viewer-access.server";

/** Someone who has just proved who they are, as Supabase Auth describes them. */
export type VerifiedUser = { id: string; email?: string | null; user_metadata?: Record<string, unknown> };

/** Claims the archive record under the member's email, recording how that went in `auth_events`. */
export async function claimArchive(
  sql: Db,
  viewer: { userId: string; email: string | null },
  record: RecordAuthEvent,
): Promise<boolean> {
  const { claimed } = await claimArchiveForUser(sql, viewer);
  await record({
    kind: "claim",
    outcome: claimed ? "succeeded" : "failed",
    email: viewer.email,
    userId: viewer.userId,
    detail: claimed ? null : "not_claimable",
  });
  return claimed;
}

/**
 * Settles what a verified sign-in makes of someone, and gives the page they go to next. The first of
 * these that applies:
 * 1. Their email has an unclaimed archive record: they claim it, and go on to the welcome steps.
 * 2. They aren't a member yet, and came with an open invite: it makes them one, and they go on to the
 *    welcome steps.
 * 3. They aren't a member yet, and filled in `/sign-up`: it becomes an application, and they wait on
 *    `/pending`. A member's draft isn't an application: it only prefills their welcome steps.
 * 4. They have a profile: they go on from wherever they are (`nextOnboardingPath`).
 * 5. Lume doesn't know them: `/unrecognized-email` lets them try another email or apply.
 */
export async function resolvePostSignIn(
  sql: Db,
  user: VerifiedUser,
  {
    inviteCode,
    record = async () => {},
    notifyAdminOnApplication,
  }: {
    inviteCode?: string | null;
    record?: RecordAuthEvent;
    notifyAdminOnApplication?: (applicantName: string, applicantEmail: string) => Promise<void>;
  } = {},
): Promise<string> {
  const email = normalizeEmail(user.email);
  if (!email) return "/sign-in?error=email";

  const viewer = { userId: user.id, email };
  const access = await getViewerAccess(sql, viewer);
  if (access.status === "deactivated") return "/deactivated";

  if (access.hasUnclaimedArchive) {
    await claimArchive(sql, viewer, record);
    return (await getViewerAccess(sql, viewer)).nextWelcomePath;
  }

  if (access.status !== "active") {
    if (inviteCode && (await redeemInvite(sql, inviteCode, { ...viewer, ...googleName(user) }))) return "/welcome";
    const applicant = await submitSignUpDraft(sql, viewer);
    if (applicant) {
      await notifyAdminOnApplication?.(applicant.name, applicant.email);
      return "/pending";
    }
  }

  const known = await sql`select 1 from public.profiles where id = ${user.id}`;
  return known.length > 0 ? access.nextWelcomePath : "/unrecognized-email";
}

/** The name a Google sign-in comes with; empty for the others. */
function googleName({ user_metadata: meta = {} }: VerifiedUser) {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  return { firstName: text(meta.given_name), lastName: text(meta.family_name) };
}
