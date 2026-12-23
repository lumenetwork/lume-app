import { Link } from "react-router";

import { ConnectionControls } from "~/components/connection-controls";
import { ExternalLink } from "~/components/external-link";
import { TagChips } from "~/components/tag-chips";
import type { MapEdge, MapNode } from "~/lib/network-map-layout";
import type { NetworkMapData } from "~/lib/network-map.server";

/** What to call a node, above its name. */
function kindOf(node: MapNode): string {
  if (node.nodeKind === "alumni") return "Alumni / Unclaimed Archive";
  if (node.nodeKind === "organization") return "Organization";
  return node.isMe ? "You" : "Active Member";
}

/** Everyone and everything a node is connected to, closest first. */
function neighborsOf(node: MapNode, { nodes, edges }: { nodes: MapNode[]; edges: MapEdge[] }) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return edges
    .filter((edge) => edge.source === node.id || edge.target === node.id)
    .map((edge) => ({ edge, peer: byId.get(edge.source === node.id ? edge.target : edge.source)! }))
    .sort((a, b) => b.edge.weight - a.edge.weight || a.peer.name.localeCompare(b.peer.name));
}

/** The panel beside the Network Map, about the person or organization selected on it. */
export function NodePanel({
  node,
  map,
  viewerId,
  onSelect,
}: {
  node: MapNode;
  map: NetworkMapData;
  viewerId: string;
  onSelect: (id: string) => void;
}) {
  const member = map.membersById[node.id];
  const organization = map.organizationsById[node.id];
  const neighbors = neighborsOf(node, map);

  return (
    <>
      <div>
        <p className="text-subhead">{kindOf(node)}</p>
        <h2 className="mt-0.5 text-lg font-bold text-ink">{node.name}</h2>
        {node.location && <p className="text-xs text-ink-muted">{node.location}</p>}
      </div>

      {member?.shortBio && <p className="text-sm text-ink">{member.shortBio}</p>}

      {node.nodeKind === "alumni" && (
        <p className="panel px-3 py-2 text-xs text-ink-muted">
          Historical member from SumApp / archive records. Contact emails and addresses are
          strictly hidden until they claim their Lume account.
        </p>
      )}

      {organization && (
        <div className="space-y-2 text-sm">
          {organization.description && <p className="text-ink">{organization.description}</p>}
          {organization.websiteUrl && (
            <ExternalLink href={organization.websiteUrl} className="link">
              {organization.websiteUrl}
            </ExternalLink>
          )}
        </div>
      )}

      <TagChips tags={node.tags} max={8} />

      {member && (
        <ConnectionControls
          key={member.id}
          member={member}
          isSelf={member.id === viewerId}
          connection={map.viewerConnections[member.id] ?? null}
        />
      )}

      <div className="border-t border-border-subtle pt-3">
        <p className="text-sm font-bold text-ink">Connections on map ({neighbors.length})</p>
        {neighbors.length === 0 ? (
          <p className="mt-1 text-xs text-ink-muted">No connections visible in current view.</p>
        ) : (
          <ul className="mt-2 max-h-60 space-y-2 overflow-y-auto text-xs">
            {neighbors.map(({ peer, edge }) => (
              <li key={peer.id} className="border border-border-subtle p-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelect(peer.id)}
                    className="cursor-pointer font-bold text-ink hover:underline"
                  >
                    {peer.name}
                  </button>
                  {/* An affiliation has a role, not a strength. */}
                  {!edge.isOrgEdge && <span className="text-ink-muted">Level {edge.weight}/4</span>}
                </div>
                {edge.reason && <p className="mt-0.5 text-ink-muted">{edge.reason}</p>}
                {edge.isOrgEdge && (node.id === viewerId || peer.id === viewerId) && (
                  <Link to="/settings/profile" draggable={false} className="link mt-1 inline-block">
                    Edit in My profile
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
