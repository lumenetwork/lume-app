import { foldAccents } from "~/lib/fold-text";
import type { MapNode } from "~/lib/network-map-layout";
import { matchesPlace } from "~/lib/region-aliases";

export type MapFilters = { query: string; tag: string; place: string };

/** The IDs of the map's nodes that match every filter in use, or null when none is. */
export function matchingNodeIds(nodes: readonly MapNode[], { query, tag, place }: MapFilters): Set<string> | null {
  const q = foldAccents(query.trim());
  const near = place.trim();
  if (!q && !tag && !near) return null;

  const matches = (node: MapNode) =>
    (!tag || node.tags.includes(tag)) &&
    (!q || [node.name, ...node.tags].some((text) => foldAccents(text).includes(q))) &&
    (!near || matchesPlace(node, near));
  return new Set(nodes.filter(matches).map((node) => node.id));
}
