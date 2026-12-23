import type { Db } from "~/lib/db.server";

/** How a member knows another: how closely, 1 to 4 (`CONNECTION_STRENGTHS`), and in their own words. */
export type Connection = { strength: number; reason: string };

/** The viewer's connections with other members, by the other's ID: those they logged, and those logged with them. */
export async function loadViewerConnections(
  sql: Db,
  viewerId: string,
): Promise<{ viewerConnections: Record<string, Connection>; incomingConnections: Record<string, Connection> }> {
  const rows = await sql<{ source: string; target: string; strength: number; reason: string }[]>`
    select source_profile_id as source, target_profile_id as target, strength, reason
    from public.connections
    where ${viewerId} in (source_profile_id, target_profile_id)
      and source_profile_id is not null
      and target_profile_id is not null
  `;
  const viewerConnections: Record<string, Connection> = {};
  const incomingConnections: Record<string, Connection> = {};
  for (const { source, target, strength, reason } of rows) {
    if (source === viewerId) viewerConnections[target] = { strength, reason };
    else incomingConnections[source] = { strength, reason };
  }
  return { viewerConnections, incomingConnections };
}

/** Logs or updates how the viewer knows another active member. False when there's no such member. */
export async function saveMemberConnection(
  sql: Db,
  viewerId: string,
  targetProfileId: string,
  { strength, reason }: Connection,
): Promise<boolean> {
  return sql.begin(async (tx) => {
    const target = await tx`
      select 1 from public.profiles where id = ${targetProfileId} and id <> ${viewerId} and status = 'active'
    `;
    if (target.length === 0) return false;

    const updated = await tx`
      update public.connections
      set strength = ${strength}, reason = ${reason}, origin = 'member', updated_at = now()
      where source_profile_id = ${viewerId} and target_profile_id = ${targetProfileId}
      returning 1
    `;
    if (updated.length === 0) {
      await tx`
        insert into public.connections (source_profile_id, target_profile_id, strength, reason, origin)
        values (${viewerId}, ${targetProfileId}, ${strength}, ${reason}, 'member')
      `;
    }
    return true;
  });
}

export async function deleteMemberConnection(sql: Db, viewerId: string, targetProfileId: string): Promise<void> {
  await sql`
    delete from public.connections
    where source_profile_id = ${viewerId} and target_profile_id = ${targetProfileId}
  `;
}
