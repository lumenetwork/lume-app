import type { Db } from "~/lib/db.server";
import { ADMIN_ROLE, checkRoleChange, type RoleInfo } from "~/lib/roles";

export async function listRoles(sql: Db): Promise<RoleInfo[]> {
  const rows = await sql<{ key: string; name: string; builtIn: boolean }[]>`
    select key, name, built_in as "builtIn"
    from public.roles
    order by built_in desc, lower(name)
  `;
  return rows;
}

export async function getUserRoles(sql: Db, profileId: string): Promise<string[]> {
  const rows = await sql<{ role_key: string }[]>`
    select role_key
    from public.user_roles
    where profile_id = ${profileId}
  `;
  return rows.map((r) => r.role_key);
}

/**
 * Updates a member's sociocratic roles (`user_roles`) and appends `granted` / `removed`
 * entries to `role_audit_log` inside a single transaction.
 */
export async function setUserRoles(
  sql: Db,
  {
    profileId,
    roleKeys,
    by,
    reason,
  }: { profileId: string; roleKeys: string[]; by: string; reason?: string },
): Promise<{ ok: true } | { ok: false; problem: string }> {
  return sql.begin(async (begun) => {
    const tx = begun as unknown as Db;
    const [profile] = await tx<{ status: string }[]>`
      select status
      from public.profiles
      where id = ${profileId}
      for no key update
    `;
    if (!profile) {
      return { ok: false as const, problem: "Member profile not found." };
    }

    const allRoles = await tx<{ key: string; name: string }[]>`
      select key, name from public.roles
    `;
    const roleMap = new Map(allRoles.map((r) => [r.key, r.name]));
    const next = [...new Set(roleKeys.filter((k) => roleMap.has(k)))];

    const currentRows = await tx<{ role_key: string }[]>`
      select role_key
      from public.user_roles
      where profile_id = ${profileId}
      for update
    `;
    const current = currentRows.map((r) => r.role_key);

    const [otherAdminsRow] = await tx<{ count: number }[]>`
      select count(*)::int as count
      from public.user_roles ur
      join public.profiles p on p.id = ur.profile_id
      where ur.role_key = ${ADMIN_ROLE}
        and ur.profile_id <> ${profileId}
        and p.status = 'active'
    `;

    const check = checkRoleChange({
      current,
      next,
      isSelf: profileId === by,
      otherAdmins: otherAdminsRow?.count ?? 0,
      reason,
      targetDeactivated: profile.status === "deactivated",
    });
    if (!check.ok) return check;

    const removed = current.filter((k) => !next.includes(k));
    for (const key of removed) {
      await tx`
        delete from public.user_roles
        where profile_id = ${profileId} and role_key = ${key}
      `;
      await tx`
        insert into public.role_audit_log (profile_id, role_key, role_name, action, actor_id, reason)
        values (${profileId}, ${key}, ${roleMap.get(key) ?? key}, 'removed', ${by}, ${reason?.trim() ?? ""})
      `;
    }

    const added = next.filter((k) => !current.includes(k));
    for (const key of added) {
      await tx`
        insert into public.user_roles (profile_id, role_key, granted_by)
        values (${profileId}, ${key}, ${by})
      `;
      await tx`
        insert into public.role_audit_log (profile_id, role_key, role_name, action, actor_id, reason)
        values (${profileId}, ${key}, ${roleMap.get(key) ?? key}, 'granted', ${by}, '')
      `;
    }

    return { ok: true as const };
  }) as Promise<{ ok: true } | { ok: false; problem: string }>;
}
