import { useMemo, useState } from "react";
import { data, Link, useSearchParams } from "react-router";

import { ConnectionDialog } from "~/components/connection-dialog";
import { MapTabs } from "~/components/map-tabs";
import { NetworkSvgMap } from "~/components/network-map/svg-map";
import { servicesContext } from "~/context";
import { parseConnectionMutationForm } from "~/lib/connections";
import {
  deleteMemberConnection,
  hasConnectedAlumni,
  loadNetworkMapData,
  saveMemberConnection,
} from "~/lib/directory.server";
import { NODE_RING } from "~/lib/network-map-config";
import { placeTextMatches } from "~/lib/region-aliases";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/network";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Network Map" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const url = new URL(request.url);
  const includeAlumni = url.searchParams.get("alumni") === "1";
  const includeOrganizations = url.searchParams.get("orgs") === "1";

  const mapData = await loadNetworkMapData(services.db(), viewerId, {
    includeAlumni,
    includeOrganizations,
  });
  // The Alumni toggle shows only when the layer would have someone on it.
  const alumniAvailable = includeAlumni ? mapData.alumniCount > 0 : await hasConnectedAlumni(services.db());

  return {
    ...mapData,
    viewerId,
    includeAlumni,
    includeOrganizations,
    alumniAvailable,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const sql = services.db();
  const form = await request.formData();

  const parsed = parseConnectionMutationForm(form);
  if (!parsed.ok) {
    return data({ connectionError: parsed.error }, { status: 400 });
  }

  if (parsed.value.action === "delete") {
    await deleteMemberConnection(sql, viewerId, parsed.value.targetProfileId);
    return { connectionStatus: "Connection removed." };
  }

  const saved = await saveMemberConnection(
    sql,
    viewerId,
    parsed.value.targetProfileId,
    parsed.value.strength,
    parsed.value.reason,
  );
  if (!saved.ok) {
    return data({ connectionError: saved.error }, { status: saved.status });
  }
  return { connectionStatus: "Connection saved on the map." };
}

export default function NetworkMapPage({ loaderData, actionData }: Route.ComponentProps) {
  const {
    nodes,
    edges,
    membersById,
    organizationsById,
    viewerConnections,
    availableTags,
    viewerId,
    includeAlumni,
    includeOrganizations,
    alumniCount,
    alumniAvailable,
  } = loaderData;

  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(viewerId);
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [editingConn, setEditingConn] = useState(false);

  const highlightedIds = useMemo(() => {
    const q = query.trim().toLowerCase();
    const r = regionFilter.trim();
    if (!q && !tagFilter && !r) return null;

    const matched = new Set<string>();
    for (const node of nodes) {
      if (tagFilter && !node.tags.includes(tagFilter)) continue;
      if (q && !node.name.toLowerCase().includes(q) && !node.tags.some((t) => t.toLowerCase().includes(q))) {
        continue;
      }
      if (r && !placeTextMatches(`${node.location} ${node.countryCode ?? ""}`, r)) continue;
      matched.add(node.id);
    }
    return matched;
  }, [nodes, query, tagFilter, regionFilter]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedId) ?? null,
    [nodes, selectedId],
  );
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const connectedNeighbors = useMemo(() => {
    if (!selectedNode) return [];
    return edges
      .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
      .map((e) => {
        const peerId = e.source === selectedNode.id ? e.target : e.source;
        const peer = nodeById.get(peerId);
        return peer ? { peer, weight: e.weight, reason: e.reason, isOrgEdge: e.isOrgEdge } : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.weight - a.weight || a.peer.name.localeCompare(b.peer.name));
  }, [edges, nodeById, selectedNode]);

  function toggleParam(key: "alumni" | "orgs", nextValue: boolean) {
    const next = new URLSearchParams(searchParams);
    if (nextValue) next.set(key, "1");
    else next.delete(key);
    setSearchParams(next);
  }

  const connectionStatus =
    actionData && "connectionStatus" in actionData ? actionData.connectionStatus : null;
  const connectionError =
    actionData && "connectionError" in actionData ? actionData.connectionError : null;

  const activeMemberDetail = selectedNode?.nodeKind === "member" ? membersById[selectedNode.id] : null;
  const orgDetail = selectedNode?.nodeKind === "organization" ? organizationsById[selectedNode.id] : null;

  return (
    <div className="space-y-5">
      <MapTabs />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-heading-1">Lume Network Map</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {nodes.length} {nodes.length === 1 ? "node" : "nodes"} · {edges.length}{" "}
            {edges.length === 1 ? "connection" : "connections"} (drag nodes to explore, scroll to
            zoom)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          {alumniAvailable && (
            <label className="flex cursor-pointer items-center gap-2 border border-border-subtle bg-surface px-3 py-1.5">
              <input
                type="checkbox"
                checked={includeAlumni}
                onChange={(e) => toggleParam("alumni", e.target.checked)}
              />
              <span>Show Alumni / Past Members{includeAlumni ? ` (${alumniCount})` : ""}</span>
            </label>
          )}
          <label className="flex cursor-pointer items-center gap-2 border border-border-subtle bg-surface px-3 py-1.5">
            <input
              type="checkbox"
              checked={includeOrganizations}
              onChange={(e) => toggleParam("orgs", e.target.checked)}
            />
            <span>Show Organizations</span>
          </label>
          <Link to="/directory" className="text-accent no-underline hover:underline">
            Directory View
          </Link>
        </div>
      </div>

      {connectionStatus && (
        <p role="status" className="bg-info px-4 py-2 text-sm text-ink">
          {connectionStatus}
        </p>
      )}
      {connectionError && (
        <p role="alert" className="form-error">
          {connectionError}
        </p>
      )}

      <div className="grid gap-3 panel p-4 md:grid-cols-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Highlight member, alumni, or org…"
          aria-label="Highlight nodes by name or tag"
          className="field"
        />
        <select
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          aria-label="Highlight by survey tag"
          className="field py-1.5 text-sm"
        >
          <option value="">All survey lineages &amp; practices</option>
          {availableTags.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          placeholder="Highlight region (e.g., Bay Area, DACH)…"
          aria-label="Highlight nodes by place"
          className="field"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-2">
          <NetworkSvgMap
            nodes={nodes}
            edges={edges}
            selectedId={selectedId}
            highlightedIds={highlightedIds}
            onSelect={(id) => {
              setEditingConn(false);
              setSelectedId(id);
            }}
          />

          <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full border-2" style={{ borderColor: NODE_RING.you }} />
              You
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full border-2" style={{ borderColor: NODE_RING.member }} />
              Active member
            </span>
            {includeAlumni && alumniCount > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-3 w-3 rounded-full border-2 border-dashed"
                  style={{ borderColor: NODE_RING.alumni }}
                />
                Alumni / unclaimed archive
              </span>
            )}
            {includeOrganizations && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-3 w-3 rounded-full border-2"
                  style={{ borderColor: NODE_RING.organization }}
                />
                Organization
              </span>
            )}
          </div>
        </div>

        <aside
          aria-label="Selected network node details"
          className="h-fit space-y-4 panel p-5"
        >
          {!selectedNode ? (
            <p className="text-sm text-ink-muted">Click any node on the map to inspect its connections.</p>
          ) : (
            <>
              <div>
                <p className="text-subhead">
                  {selectedNode.nodeKind === "alumni"
                    ? "Alumni / Unclaimed Archive"
                    : selectedNode.nodeKind === "organization"
                      ? "Organization"
                      : selectedNode.isMe
                        ? "You"
                        : "Active Member"}
                </p>
                <h2 className="mt-0.5 text-lg font-bold text-ink">{selectedNode.name}</h2>
                {selectedNode.location && (
                  <p className="text-xs text-ink-muted">{selectedNode.location}</p>
                )}
              </div>

              {activeMemberDetail?.shortBio && (
                <p className="text-sm text-ink">{activeMemberDetail.shortBio}</p>
              )}

              {selectedNode.nodeKind === "alumni" && (
                <p className="panel px-3 py-2 text-xs text-ink-muted">
                  Historical member from SumApp / archive records. Contact emails and addresses are
                  strictly hidden until they claim their Lume account.
                </p>
              )}

              {orgDetail && (
                <div className="space-y-2 text-sm">
                  {orgDetail.description && <p className="text-ink">{orgDetail.description}</p>}
                  {orgDetail.websiteUrl && (
                    <a
                      href={orgDetail.websiteUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="link"
                    >
                      {orgDetail.websiteUrl}
                    </a>
                  )}
                </div>
              )}

              {selectedNode.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedNode.tags.slice(0, 8).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-surface-alt px-2.5 py-0.5 text-[11px] font-medium text-ink"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {selectedNode.nodeKind === "member" && (
                <div className="flex flex-wrap gap-2">
                  <Link to={`/members/${selectedNode.id}`} draggable={false} className="btn">
                    View full profile
                  </Link>
                  {selectedNode.id !== viewerId && (
                    <button
                      type="button"
                      onClick={() => setEditingConn((v) => !v)}
                      className="cursor-pointer border border-accent px-3 py-2 text-sm font-medium text-accent hover:bg-accent hover:text-white"
                    >
                      {viewerConnections[selectedNode.id] ? "Update connection" : "Log connection"}
                    </button>
                  )}
                </div>
              )}

              {editingConn && selectedNode.nodeKind === "member" && selectedNode.id !== viewerId && (
                <ConnectionDialog
                  targetProfileId={selectedNode.id}
                  targetName={selectedNode.name}
                  existing={viewerConnections[selectedNode.id] ?? null}
                  onClose={() => setEditingConn(false)}
                />
              )}

              <div className="border-t border-border-subtle pt-3">
                <p className="text-sm font-bold text-ink">
                  Connections on map ({connectedNeighbors.length})
                </p>
                {connectedNeighbors.length === 0 ? (
                  <p className="mt-1 text-xs text-ink-muted">No connections visible in current view.</p>
                ) : (
                  <ul className="mt-2 max-h-60 space-y-2 overflow-y-auto text-xs">
                    {connectedNeighbors.map(({ peer, weight, reason, isOrgEdge }) => (
                      <li key={peer.id} className="border border-border-subtle p-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingConn(false);
                              setSelectedId(peer.id);
                            }}
                            className="cursor-pointer font-bold text-ink hover:underline"
                          >
                            {peer.name}
                          </button>
                          {/* An affiliation has a role, not a strength. */}
                          {!isOrgEdge && <span className="text-ink-muted">Level {weight}/4</span>}
                        </div>
                        {reason && <p className="mt-0.5 text-ink-muted">{reason}</p>}
                        {isOrgEdge && (selectedNode.id === viewerId || peer.id === viewerId) && (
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
          )}
        </aside>
      </div>
    </div>
  );
}
