import type { Db } from "~/lib/db.server";
import { toPublicAlumniMapNode } from "~/lib/legacy-import";
import type { MatchMember } from "~/lib/matching";
import type { MapEdge, MapNode } from "~/lib/network-map-layout";
import type { ContactLink } from "~/lib/survey";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DirectoryMemberCard = MatchMember & {
  email: string | null;
  timeZone: string | null;
  contactLinks: ContactLink[];
  allowDirectMessages: boolean;
  allTags: string[];
  affiliations: { organizationId: string; name: string; roleTitle: string }[];
};

export type DirectoryOrganizationCard = {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  logoR2Key: string | null;
  description: string;
  members: { id: string; displayName: string; roleTitle: string; avatarR2Key: string | null }[];
};

export type ViewerConnectionRecord = {
  strength: number;
  reason: string;
};

export type DirectoryData = {
  members: DirectoryMemberCard[];
  organizations: DirectoryOrganizationCard[];
  viewerMember: DirectoryMemberCard | null;
  viewerConnections: Record<string, ViewerConnectionRecord>;
  incomingConnections: Record<string, ViewerConnectionRecord>;
  availableTags: string[];
};

type ActiveMemberRow = {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string;
  avatarR2Key: string | null;
  shortBio: string | null;
  location: string | null;
  countryCode: string | null;
  timeZone: string | null;
  email: string | null;
  contactLinks: unknown;
  allowDirectMessages: boolean;
};

type AnswerJoinRow = {
  profileId: string;
  questionKey: string;
  selectedValues: string[] | null;
  otherText: string;
  textValue: string;
};

type AffiliationJoinRow = {
  profileId: string;
  organizationId: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  logoR2Key: string | null;
  description: string;
  roleTitle: string;
};

function parseLinks(raw: unknown): ContactLink[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is ContactLink => {
      if (!item || typeof item !== "object") return false;
      const obj = item as Record<string, unknown>;
      return typeof obj.url === "string" && obj.url.startsWith("http") && typeof obj.label === "string";
    })
    .slice(0, 6);
}

function hydrateMemberBuckets(
  memberRows: ActiveMemberRow[],
  answerRows: AnswerJoinRow[],
  affiliationRows: AffiliationJoinRow[],
): { members: DirectoryMemberCard[]; availableTags: string[] } {
  const answersByProfile = new Map<string, AnswerJoinRow[]>();
  for (const row of answerRows) {
    const list = answersByProfile.get(row.profileId);
    if (list) list.push(row);
    else answersByProfile.set(row.profileId, [row]);
  }

  const orgsByProfile = new Map<string, AffiliationJoinRow[]>();
  for (const row of affiliationRows) {
    const list = orgsByProfile.get(row.profileId);
    if (list) list.push(row);
    else orgsByProfile.set(row.profileId, [row]);
  }

  const tagPool = new Set<string>();

  const members: DirectoryMemberCard[] = memberRows.map((row) => {
    const rows = answersByProfile.get(row.id) ?? [];
    const practices: string[] = [];
    const lineages: string[] = [];
    const skillsOfferings: string[] = [];
    const areasSeeking: string[] = [];
    let growingEdge = "";
    const extraTags: string[] = [];

    for (const ans of rows) {
      const vals = (ans.selectedValues ?? []).map((v) => v.trim()).filter(Boolean);
      const other = (ans.otherText ?? "").trim();
      const combined = other ? [...vals, other] : vals;

      if (ans.questionKey === "practices_modalities") practices.push(...combined);
      else if (ans.questionKey === "theoretical_lineages") lineages.push(...combined);
      else if (ans.questionKey === "skills_offerings") skillsOfferings.push(...combined);
      else if (ans.questionKey === "areas_to_collaborate") areasSeeking.push(...combined);
      else if (ans.questionKey === "growing_edge") growingEdge = (ans.textValue ?? "").trim();
      else extraTags.push(...combined);
    }

    const allTags = Array.from(
      new Set([...lineages, ...practices, ...skillsOfferings, ...areasSeeking, ...extraTags]),
    );
    for (const t of allTags) tagPool.add(t);

    const affs = (orgsByProfile.get(row.id) ?? []).map((a) => ({
      organizationId: a.organizationId,
      name: a.name,
      roleTitle: a.roleTitle,
    }));

    return {
      id: row.id,
      displayName: row.displayName || `${row.firstName} ${row.lastName}`.trim() || "Member",
      firstName: row.firstName || row.displayName.split(/\s+/)[0] || "Member",
      avatarR2Key: row.avatarR2Key,
      shortBio: row.shortBio,
      location: row.location,
      countryCode: row.countryCode,
      timeZone: row.timeZone,
      email: row.email,
      contactLinks: parseLinks(row.contactLinks),
      allowDirectMessages: row.allowDirectMessages,
      practices: Array.from(new Set(practices)),
      lineages: Array.from(new Set(lineages)),
      growingEdge,
      skillsOfferings: Array.from(new Set(skillsOfferings)),
      areasSeeking: Array.from(new Set(areasSeeking)),
      organizationNames: affs.map((a) => a.name),
      allTags,
      affiliations: affs,
    };
  });

  return {
    members,
    availableTags: Array.from(tagPool).sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * Loads active, directory-visible members (`DIR-1`), affiliated organizations (`DIR-2`),
 * and viewer connections. Never reads `user_archive` or `private_member_addresses`.
 */
export async function loadDirectoryData(sql: Db, viewerId: string): Promise<DirectoryData> {
  const memberRows = await sql<ActiveMemberRow[]>`
    select p.id,
           p.first_name as "firstName",
           p.last_name as "lastName",
           p.display_name as "displayName",
           p.avatar_r2_key as "avatarR2Key",
           p.short_bio as "shortBio",
           p.location,
           p.country_code as "countryCode",
           p.time_zone as "timeZone",
           case when p.show_email then p.email else null end as email,
           p.contact_links as "contactLinks",
           coalesce(mp.allow_direct_messages, true) as "allowDirectMessages"
    from public.profiles p
    left join public.member_preferences mp on mp.profile_id = p.id
    where p.status = 'active'
      and (coalesce(mp.show_in_directory, true) = true or p.id = ${viewerId})
    order by p.display_name asc
  `;

  const profileIds = memberRows.map((m) => m.id);
  const answerRows =
    profileIds.length > 0
      ? await sql<AnswerJoinRow[]>`
          select pa.profile_id as "profileId",
                 q.question_key as "questionKey",
                 pa.selected_values as "selectedValues",
                 pa.other_text as "otherText",
                 pa.text_value as "textValue"
          from public.profile_answers pa
          join public.survey_questions q on q.id = pa.question_id
          where q.hidden = false
            and pa.profile_id = any(${profileIds}::uuid[])
        `
      : [];

  const affiliationRows =
    profileIds.length > 0
      ? await sql<AffiliationJoinRow[]>`
          select po.profile_id as "profileId",
                 o.id as "organizationId",
                 o.name,
                 o.slug,
                 o.website_url as "websiteUrl",
                 o.logo_r2_key as "logoR2Key",
                 o.description,
                 po.role_title as "roleTitle"
          from public.profile_organizations po
          join public.organizations o on o.id = po.organization_id
          where po.profile_id = any(${profileIds}::uuid[])
          order by o.name asc
        `
      : [];

  const { members, availableTags } = hydrateMemberBuckets(memberRows, answerRows, affiliationRows);

  const visibleMembers = members.filter((m) => m.id !== viewerId || memberRows.some((r) => r.id === viewerId));
  const memberById = new Map(visibleMembers.map((m) => [m.id, m]));

  const orgRows = await sql<{
    id: string;
    name: string;
    slug: string;
    websiteUrl: string | null;
    logoR2Key: string | null;
    description: string;
  }[]>`
    select id, name, slug, website_url as "websiteUrl", logo_r2_key as "logoR2Key", description
    from public.organizations
    order by name asc
  `;

  const organizations: DirectoryOrganizationCard[] = orgRows.map((org) => {
    const linked = affiliationRows
      .filter((a) => a.organizationId === org.id && memberById.has(a.profileId))
      .map((a) => {
        const m = memberById.get(a.profileId)!;
        return {
          id: m.id,
          displayName: m.displayName,
          roleTitle: a.roleTitle,
          avatarR2Key: m.avatarR2Key,
        };
      });
    return { ...org, members: linked };
  });

  const connRows = await sql<{
    sourceProfileId: string | null;
    targetProfileId: string | null;
    strength: number;
    reason: string;
  }[]>`
    select source_profile_id as "sourceProfileId",
           target_profile_id as "targetProfileId",
           strength,
           reason
    from public.connections
    where (source_profile_id = ${viewerId} and target_profile_id is not null)
       or (target_profile_id = ${viewerId} and source_profile_id is not null)
  `;

  const viewerConnections: Record<string, ViewerConnectionRecord> = {};
  const incomingConnections: Record<string, ViewerConnectionRecord> = {};
  for (const c of connRows) {
    if (c.sourceProfileId === viewerId && c.targetProfileId) {
      viewerConnections[c.targetProfileId] = { strength: c.strength, reason: c.reason };
    } else if (c.targetProfileId === viewerId && c.sourceProfileId) {
      incomingConnections[c.sourceProfileId] = { strength: c.strength, reason: c.reason };
    }
  }

  return {
    members: visibleMembers,
    organizations,
    viewerMember: memberById.get(viewerId) ?? null,
    viewerConnections,
    incomingConnections,
    availableTags,
  };
}

export type NetworkMapData = {
  nodes: MapNode[];
  edges: MapEdge[];
  membersById: Record<string, DirectoryMemberCard>;
  organizationsById: Record<string, DirectoryOrganizationCard>;
  viewerConnections: Record<string, ViewerConnectionRecord>;
  availableTags: string[];
  alumniCount: number;
};

function mergeUndirectedEdges(rawEdges: MapEdge[]): MapEdge[] {
  const map = new Map<string, MapEdge>();
  for (const edge of rawEdges) {
    if (edge.source === edge.target) continue;
    const key = edge.source < edge.target ? `${edge.source}|${edge.target}` : `${edge.target}|${edge.source}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, edge);
      continue;
    }
    const combinedReason = [existing.reason, edge.reason]
      .filter(Boolean)
      .filter((r, i, arr) => arr.indexOf(r) === i)
      .join(" | ");
    map.set(key, {
      ...existing,
      weight: Math.max(existing.weight, edge.weight),
      reason: combinedReason,
    });
  }
  return Array.from(map.values());
}

/**
 * Whether any unclaimed archive member has a connection. The map's Alumni layer shows only those,
 * so without one the layer would be empty.
 */
export async function hasConnectedAlumni(sql: Db): Promise<boolean> {
  const [row] = await sql<{ found: boolean }[]>`
    select exists (
      select 1
      from public.connections c
      join public.user_archive ua on ua.id in (c.source_archive_id, c.target_archive_id)
      where ua.claimed_by_user_id is null
    ) as found
  `;
  return row?.found ?? false;
}

/**
 * Loads Network Map nodes & edges across active members (`NET-1`), SumApp + member connections
 * (`NET-3`), optional Alumni `user_archive` overlay (`NET-4`, strictly redacted via
 * `toPublicAlumniMapNode`), and optional Organization nodes (`NET-5`).
 */
export async function loadNetworkMapData(
  sql: Db,
  viewerId: string,
  options: { includeAlumni: boolean; includeOrganizations: boolean },
): Promise<NetworkMapData> {
  const directory = await loadDirectoryData(sql, viewerId);
  const membersById: Record<string, DirectoryMemberCard> = {};
  const nodes: MapNode[] = [];

  for (const member of directory.members) {
    membersById[member.id] = member;
    nodes.push({
      id: member.id,
      nodeKind: "member",
      name: member.displayName,
      firstName: member.firstName,
      avatarSrc: member.avatarR2Key ? `/media/${member.avatarR2Key}` : null,
      tags: member.allTags,
      location: member.location ?? "",
      countryCode: member.countryCode,
      isMe: member.id === viewerId,
    });
  }

  const rawEdges: MapEdge[] = [];
  const activeSet = new Set(Object.keys(membersById));

  const memberConns = await sql<{
    sourceProfileId: string;
    targetProfileId: string;
    strength: number;
    reason: string;
  }[]>`
    select source_profile_id as "sourceProfileId",
           target_profile_id as "targetProfileId",
           strength,
           reason
    from public.connections
    where source_profile_id is not null
      and target_profile_id is not null
  `;

  for (const edge of memberConns) {
    if (activeSet.has(edge.sourceProfileId) && activeSet.has(edge.targetProfileId)) {
      rawEdges.push({
        source: edge.sourceProfileId,
        target: edge.targetProfileId,
        weight: edge.strength,
        reason: edge.reason,
      });
    }
  }

  let alumniCount = 0;
  if (options.includeAlumni) {
    const archiveRows = await sql<{
      id: string;
      displayName: string;
      firstName: string | null;
      avatarR2Key: string | null;
      countryCode: string | null;
    }[]>`
      select distinct ua.id,
             ua.display_name as "displayName",
             ua.first_name as "firstName",
             ua.avatar_r2_key as "avatarR2Key",
             ua.country_code as "countryCode"
      from public.user_archive ua
      where ua.claimed_by_user_id is null
        and (
          exists (select 1 from public.connections c where c.source_archive_id = ua.id)
          or exists (select 1 from public.connections c where c.target_archive_id = ua.id)
        )
    `;

    const archiveIds = archiveRows.map((a) => a.id);
    const attrRows =
      archiveIds.length > 0
        ? await sql<{ archiveId: string; answerValues: string[] | null }[]>`
            select archive_id as "archiveId", answer_values as "answerValues"
            from public.legacy_survey_attributes
            where archive_id = any(${archiveIds}::uuid[])
          `
        : [];

    const attrsByArchive = new Map<string, { answerValues: string[] }[]>();
    for (const row of attrRows) {
      const list = attrsByArchive.get(row.archiveId) ?? [];
      list.push({ answerValues: row.answerValues ?? [] });
      attrsByArchive.set(row.archiveId, list);
    }

    const alumniSet = new Set(archiveIds);
    for (const arch of archiveRows) {
      const publicNode = toPublicAlumniMapNode(arch, attrsByArchive.get(arch.id) ?? []);
      alumniCount += 1;
      nodes.push({
        id: publicNode.id,
        nodeKind: "alumni",
        name: publicNode.displayName,
        firstName: publicNode.firstName,
        avatarSrc: publicNode.avatarUrl,
        tags: publicNode.tags,
        location: "",
        countryCode: publicNode.countryCode,
        isMe: false,
      });
    }

    if (alumniSet.size > 0) {
      const archEdges = await sql<{
        sourceProfileId: string | null;
        sourceArchiveId: string | null;
        targetProfileId: string | null;
        targetArchiveId: string | null;
        strength: number;
        reason: string;
      }[]>`
        select source_profile_id as "sourceProfileId",
               source_archive_id as "sourceArchiveId",
               target_profile_id as "targetProfileId",
               target_archive_id as "targetArchiveId",
               strength,
               reason
        from public.connections
        where source_archive_id is not null or target_archive_id is not null
      `;

      for (const e of archEdges) {
        const src =
          e.sourceProfileId && activeSet.has(e.sourceProfileId)
            ? e.sourceProfileId
            : e.sourceArchiveId && alumniSet.has(e.sourceArchiveId)
              ? `archive:${e.sourceArchiveId}`
              : null;
        const tgt =
          e.targetProfileId && activeSet.has(e.targetProfileId)
            ? e.targetProfileId
            : e.targetArchiveId && alumniSet.has(e.targetArchiveId)
              ? `archive:${e.targetArchiveId}`
              : null;
        if (src && tgt) {
          rawEdges.push({ source: src, target: tgt, weight: e.strength, reason: e.reason });
        }
      }
    }
  }

  const organizationsById: Record<string, DirectoryOrganizationCard> = {};
  if (options.includeOrganizations) {
    for (const org of directory.organizations) {
      if (org.members.length === 0) continue;
      const orgNodeId = `org:${org.id}`;
      organizationsById[orgNodeId] = org;
      nodes.push({
        id: orgNodeId,
        nodeKind: "organization",
        name: org.name,
        firstName: org.name,
        avatarSrc: org.logoR2Key ? `/media/${org.logoR2Key}` : null,
        tags: [],
        location: "",
        countryCode: null,
        isMe: false,
      });
      for (const m of org.members) {
        if (!activeSet.has(m.id)) continue;
        rawEdges.push({
          source: m.id,
          target: orgNodeId,
          // Only how the line is drawn: an affiliation has a role, not a strength.
          weight: 2,
          reason: m.roleTitle || "Affiliated organization",
          isOrgEdge: true,
        });
      }
    }
  }

  return {
    nodes,
    edges: mergeUndirectedEdges(rawEdges),
    membersById,
    organizationsById,
    viewerConnections: directory.viewerConnections,
    availableTags: directory.availableTags,
    alumniCount,
  };
}

export async function saveMemberConnection(
  sql: Db,
  viewerId: string,
  targetProfileId: string,
  strength: number,
  reason: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!UUID_RE.test(targetProfileId) || targetProfileId === viewerId) {
    return { ok: false, status: 400, error: "Choose another active member to connect with." };
  }
  if (!Number.isInteger(strength) || strength < 1 || strength > 4) {
    return { ok: false, status: 400, error: "Select a connection depth between 1 and 4." };
  }

  return sql.begin(async (begun) => {
    const tx = begun as unknown as Db;
    const [target] = await tx<{ id: string }[]>`
      select id from public.profiles where id = ${targetProfileId} and status = 'active' limit 1
    `;
    if (!target) {
      return { ok: false as const, status: 404, error: "That member could not be found." };
    }

    const updated = await tx<{ id: string }[]>`
      update public.connections
      set strength = ${strength},
          reason = ${reason},
          origin = 'member',
          updated_at = now()
      where source_profile_id = ${viewerId}
        and target_profile_id = ${targetProfileId}
      returning id
    `;

    if (updated.length === 0) {
      await tx`
        insert into public.connections (
          source_profile_id, target_profile_id, strength, reason, origin
        )
        values (${viewerId}, ${targetProfileId}, ${strength}, ${reason}, 'member')
      `;
    }

    return { ok: true as const };
  }) as Promise<{ ok: true } | { ok: false; status: number; error: string }>;
}

export async function deleteMemberConnection(
  sql: Db,
  viewerId: string,
  targetProfileId: string,
): Promise<void> {
  if (!UUID_RE.test(targetProfileId)) return;
  await sql`
    delete from public.connections
    where source_profile_id = ${viewerId}
      and target_profile_id = ${targetProfileId}
  `;
}
