import type { Db } from "~/lib/db.server";
import { ADMIN_ROLE } from "~/lib/roles";
import { setUserRoles } from "~/lib/roles.server";

export const DEACTIVATED_REASON = "Account was deactivated";

/**
 * Deactivates `profileId`'s account for `by` (either self or an Admin).
 * Strips all held roles with an audit trail (`DEACTIVATED_REASON`) and marks `status = 'deactivated'`.
 */
export async function deactivateAccount(
  sql: Db,
  { profileId, by }: { profileId: string; by: string },
): Promise<{ ok: true } | { ok: false; problem: string }> {
  return sql.begin(async (begun) => {
    const tx = begun as unknown as Db;
    const [profile] = await tx<{ status: string }[]>`
      select status
      from public.profiles
      where id = ${profileId}
      for no key update
    `;
    if (!profile || profile.status === "deactivated") {
      return { ok: false as const, problem: "This account is already deactivated." };
    }

    const roleUpdate = await setUserRoles(tx, {
      profileId,
      roleKeys: [],
      by,
      reason: DEACTIVATED_REASON,
    });
    if (!roleUpdate.ok) return roleUpdate;

    await tx`
      update public.profiles
      set status = 'deactivated',
          deactivated_at = now(),
          deactivated_by = ${by},
          updated_at = now()
      where id = ${profileId}
    `;

    return { ok: true as const };
  }) as Promise<{ ok: true } | { ok: false; problem: string }>;
}

/** Reactivates a deactivated account. Past roles are not automatically restored. */
export async function reactivateAccount(sql: Db, profileId: string): Promise<void> {
  await sql`
    update public.profiles
    set status = 'active',
        deactivated_at = null,
        deactivated_by = null,
        updated_at = now()
    where id = ${profileId}
  `;
}

/** True when `userId` is the sole active Admin and therefore cannot deactivate themselves. */
export async function isOnlyAdmin(sql: Db, userId: string): Promise<boolean> {
  const [row] = await sql<{ only: boolean }[]>`
    select coalesce(bool_or(ur.profile_id = ${userId}) and count(*) = 1, false) as only
    from public.user_roles ur
    join public.profiles p on p.id = ur.profile_id
    where ur.role_key = ${ADMIN_ROLE}
      and p.status = 'active'
  `;
  return row?.only ?? false;
}
