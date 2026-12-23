import type { Connection } from "~/lib/connections.server";
import type { Db } from "~/lib/db.server";
import { type DirectoryMemberCard, type DirectoryOrganizationCard, loadDirectoryData } from "~/lib/directory.server";
import { groupBy } from "~/lib/group-by";
import { mediaUrl } from "~/lib/media";
import type { MapEdge, MapNode } from "~/lib/network-map-layout";
import { pairKey } from "~/lib/pair-key";

export type NetworkMapData = {
  nodes: MapNode[];
  edges: MapEdge[];
  membersById: Record<string, DirectoryMemberCard>;
  organizationsById: Record<string, DirectoryOrganizationCard>;
  viewerConnections: Record<string, Connection>;
  availableTags: string[];
  alumniCount: number;
};

const mediaSrc = (key: string | null) => (key ? mediaUrl(key) : null);

/**
 * One line per pair of nodes: connections logged from both sides join, at the closer depth, with both
 * reasons. A line runs the same way whoever logged it, which keeps its curve on one side.
 */
function mergeUndirectedEdges(edges: MapEdge[]): MapEdge[] {
  const byPair = groupBy(edges, ({ source, target }) => pairKey(source, target));
  return [...byPair.values()].map((pair) => {
    const [source, target] = [pair[0]!.source, pair[0]!.target].sort();
    return {
      source: source!,
      target: target!,
      weight: Math.max(...pair.map((edge) => edge.weight)),
      reason: [...new Set(pair.map((edge) => edge.reason).filter(Boolean))].join(" | "),
    };
  });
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
  return row!.found;
}

const EMAIL_IN_TEXT = /[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/g;

/**
 * The unclaimed archive members with a connection, as map nodes (`NET-4`, `MIG-2`). They haven't agreed
 * to be shown here, so their emails and addresses aren't read, and an email typed into a survey answer
 * is taken out.
 */
async function loadAlumniNodes(sql: Db): Promise<MapNode[]> {
  const alumni = await sql<{
    id: string;
    displayName: string;
    firstName: string | null;
    avatarR2Key: string | null;
    countryCode: string | null;
    answers: string[];
  }[]>`
    select ua.id,
           ua.display_name as "displayName",
           ua.first_name as "firstName",
           ua.avatar_r2_key as "avatarR2Key",
           ua.country_code as "countryCode",
           array(
             select unnest(a.answer_values) from public.legacy_survey_attributes a where a.archive_id = ua.id
           ) as answers
    from public.user_archive ua
    where ua.claimed_by_user_id is null
      and exists (select 1 from public.connections c where ua.id in (c.source_archive_id, c.target_archive_id))
  `;
  return alumni.map((person) => {
    const tags = person.answers.map((answer) => answer.replace(EMAIL_IN_TEXT, "").trim());
    return {
      id: `archive:${person.id}`,
      nodeKind: "alumni",
      name: person.displayName,
      firstName: person.firstName || person.displayName.split(/\s+/)[0] || "Member",
      avatarSrc: mediaSrc(person.avatarR2Key),
      tags: [...new Set(tags)].filter((tag) => tag.length > 0 && tag.length <= 80),
      location: "",
      countryCode: person.countryCode,
      isMe: false,
    };
  });
}

/**
 * Loads the Network Map: the directory's members (`NET-1`) and the connections between them (`NET-3`)
 * with, when asked for, unclaimed archive members (`NET-4`) and members' organizations (`NET-5`).
 */
export async function loadNetworkMapData(
  sql: Db,
  viewerId: string,
  options: { includeAlumni: boolean; includeOrganizations: boolean },
): Promise<NetworkMapData> {
  const directory = await loadDirectoryData(sql, viewerId);
  const alumniNodes = options.includeAlumni ? await loadAlumniNodes(sql) : [];
  const organizations = options.includeOrganizations ? directory.organizations.filter((o) => o.members.length > 0) : [];
  const organizationNodeId = (organization: DirectoryOrganizationCard) => `org:${organization.id}`;

  const nodes: MapNode[] = [
    ...directory.members.map((member): MapNode => ({
      id: member.id,
      nodeKind: "member",
      name: member.displayName,
      firstName: member.firstName,
      avatarSrc: mediaSrc(member.avatarR2Key),
      tags: member.allTags,
      location: member.location ?? "",
      countryCode: member.countryCode,
      isMe: member.id === viewerId,
    })),
    ...alumniNodes,
    ...organizations.map((organization): MapNode => ({
      id: organizationNodeId(organization),
      nodeKind: "organization",
      name: organization.name,
      firstName: organization.name,
      avatarSrc: mediaSrc(organization.logoR2Key),
      tags: [],
      location: "",
      countryCode: null,
      isMe: false,
    })),
  ];

  // Each end of a connection is a member or an archive record, never both.
  const connections = await sql<MapEdge[]>`
    select coalesce(source_profile_id::text, 'archive:' || source_archive_id) as source,
           coalesce(target_profile_id::text, 'archive:' || target_archive_id) as target,
           strength as weight,
           reason
    from public.connections
    order by source, target
  `;
  const shown = new Set(nodes.map((node) => node.id));
  const affiliations = organizations.flatMap((organization) =>
    organization.members.map((member): MapEdge => ({
      source: member.id,
      target: organizationNodeId(organization),
      // Only how the line is drawn: an affiliation has a role, not a strength.
      weight: 2,
      reason: member.roleTitle || "Affiliated organization",
      isOrgEdge: true,
    })),
  );

  return {
    nodes,
    edges: [
      ...mergeUndirectedEdges(connections.filter((edge) => shown.has(edge.source) && shown.has(edge.target))),
      ...affiliations,
    ],
    membersById: Object.fromEntries(directory.members.map((member) => [member.id, member])),
    organizationsById: Object.fromEntries(organizations.map((o) => [organizationNodeId(o), o])),
    viewerConnections: directory.viewerConnections,
    availableTags: directory.availableTags,
    alumniCount: alumniNodes.length,
  };
}
