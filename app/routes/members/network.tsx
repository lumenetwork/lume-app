import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { MapTabs } from "~/components/map-tabs";
import { FormError, StatusMessage } from "~/components/messages";
import { NodePanel } from "~/components/network-map/node-panel";
import { NetworkSvgMap } from "~/components/network-map/svg-map";
import { connectionFormAction } from "~/lib/connection-form.server";
import { matchingNodeIds } from "~/lib/map-search";
import { NODE_RING } from "~/lib/network-map-config";
import { hasConnectedAlumni, loadNetworkMapData } from "~/lib/network-map.server";
import { pick } from "~/lib/pick";
import { requireOnboardedMember, signedIn } from "~/middleware/guards.server";
import type { Route } from "./+types/network";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Network Map" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { sql, viewerId } = signedIn(context);
  const url = new URL(request.url);
  const includeAlumni = url.searchParams.get("alumni") === "1";
  const includeOrganizations = url.searchParams.get("orgs") === "1";

  const mapData = await loadNetworkMapData(sql, viewerId, {
    includeAlumni,
    includeOrganizations,
  });
  // The Alumni toggle shows only when the layer would have someone on it.
  const alumniAvailable = includeAlumni ? mapData.alumniCount > 0 : await hasConnectedAlumni(sql);

  return {
    ...mapData,
    viewerId,
    includeAlumni,
    includeOrganizations,
    alumniAvailable,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { sql, viewerId } = signedIn(context);
  return connectionFormAction(request, sql, viewerId, "Connection saved on the map.");
}

/** One line of the map's key. */
function KeyItem({ color, dashed = false, children }: { color: string; dashed?: boolean; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-3 w-3 rounded-full border-2 ${dashed ? "border-dashed" : ""}`} style={{ borderColor: color }} />
      {children}
    </span>
  );
}

function LayerToggle({ label, ...input }: { label: string } & React.ComponentProps<"input">) {
  return (
    <label className="flex cursor-pointer items-center gap-2 border border-border-subtle bg-surface px-3 py-1.5">
      <input type="checkbox" {...input} />
      <span>{label}</span>
    </label>
  );
}

export default function NetworkMapPage({ loaderData, actionData }: Route.ComponentProps) {
  const { nodes, edges, availableTags, viewerId, includeAlumni, includeOrganizations, alumniCount, alumniAvailable } =
    loaderData;

  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(viewerId);
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [regionFilter, setRegionFilter] = useState("");

  const highlightedIds = useMemo(
    () => matchingNodeIds(nodes, { query, tag: tagFilter, place: regionFilter }),
    [nodes, query, tagFilter, regionFilter],
  );
  const selectedNode = nodes.find((node) => node.id === selectedId);

  function toggleLayer(key: "alumni" | "orgs", shown: boolean) {
    const next = new URLSearchParams(searchParams);
    if (shown) next.set(key, "1");
    else next.delete(key);
    setSearchParams(next);
  }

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
            <LayerToggle
              label={`Show Alumni / Past Members${includeAlumni ? ` (${alumniCount})` : ""}`}
              checked={includeAlumni}
              onChange={(e) => toggleLayer("alumni", e.target.checked)}
            />
          )}
          <LayerToggle
            label="Show Organizations"
            checked={includeOrganizations}
            onChange={(e) => toggleLayer("orgs", e.target.checked)}
          />
          <Link to="/directory" className="text-accent no-underline hover:underline">
            Directory View
          </Link>
        </div>
      </div>

      <StatusMessage className="bg-info px-4 py-2 text-sm text-ink">{pick(actionData, "connectionStatus")}</StatusMessage>
      <FormError>{pick(actionData, "connectionError")}</FormError>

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
            selectedId={selectedNode?.id ?? null}
            highlightedIds={highlightedIds}
            onSelect={setSelectedId}
          />
          <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
            <KeyItem color={NODE_RING.you}>You</KeyItem>
            <KeyItem color={NODE_RING.member}>Active member</KeyItem>
            {includeAlumni && alumniCount > 0 && (
              <KeyItem color={NODE_RING.alumni} dashed>
                Alumni / unclaimed archive
              </KeyItem>
            )}
            {includeOrganizations && <KeyItem color={NODE_RING.organization}>Organization</KeyItem>}
          </div>
        </div>

        <aside aria-label="Selected network node details" className="h-fit space-y-4 panel p-5">
          {selectedNode ? (
            <NodePanel node={selectedNode} map={loaderData} viewerId={viewerId} onSelect={setSelectedId} />
          ) : (
            <p className="text-sm text-ink-muted">Click any node on the map to inspect its connections.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
