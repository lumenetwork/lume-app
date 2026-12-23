/**
 * Deterministic d3-force network map layout engine (CHSF port):
 * backbone edge filtering, hub exclusion + neighbor-centroid placement, golden-angle spiral
 * initialization, degree-1 leaf fan-out, outer asteroid belt for isolates, Louvain community
 * clustering, and sinusoidal ambient float helpers.
 */
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Force,
  type Simulation,
  type SimulationLinkDatum,
} from "d3-force";
import Graph from "graphology";
import louvain from "graphology-communities-louvain";

import { groupBy } from "~/lib/group-by";
import { pairKey } from "~/lib/pair-key";
import { hashString, mulberry32 } from "~/lib/seeded-random";

import {
  DEFAULT_NETWORK_MAP_CONFIG,
  type NetworkMapConfig,
} from "./network-map-config";

export type MapNodeKind = "member" | "alumni" | "organization";

export type MapNode = {
  id: string;
  nodeKind: MapNodeKind;
  name: string;
  firstName: string;
  avatarSrc: string | null;
  tags: string[];
  location: string;
  countryCode: string | null;
  isMe: boolean;
};

export type MapEdge = {
  source: string;
  target: string;
  weight: number;
  reason: string;
  isOrgEdge?: boolean;
};

export type SimNode = MapNode & {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
  radius: number;
  homeX: number;
  homeY: number;
  isIsolate: boolean;
  index?: number;
};

type LayoutLink = SimulationLinkDatum<SimNode> & {
  weight: number;
};

export type NetworkLayoutResult = {
  nodes: SimNode[];
  simulation: Simulation<SimNode, LayoutLink>;
  backboneEdges: MapEdge[];
  hubIds: Set<string>;
  communities: Map<string, number>;
};

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function layoutSeed(nodes: MapNode[], edges: MapEdge[]) {
  const nodePart = nodes.map((n) => n.id).sort().join("|");
  const edgePart = edges.map((e) => `${pairKey(e.source, e.target)}:${e.weight}`).sort().join("|");
  return hashString(`${nodePart}#${edgePart}`);
}

export function pointInDisk(
  index: number,
  count: number,
  salt: number,
  cx: number,
  cy: number,
  radius: number,
) {
  const angle = index * GOLDEN_ANGLE + (salt % 29) * 0.07;
  const t = (index + 0.4 + (salt % 17) / 40) / Math.max(count, 1);
  const r = radius * Math.sqrt(Math.min(1, Math.max(0.04, t)));
  return { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
}

export function innerOuterLayout(options: {
  extra: number;
  usable: number;
  peripheryCount: number;
  footprint: number;
  emptyZone?: number;
}) {
  const spread = 0.9 + options.extra / 180;
  const emptyZone = Math.max(0, options.emptyZone ?? 0);
  const beltInner = Math.max(options.usable * 0.96, 48) + emptyZone;
  const packing = Math.max(options.footprint * spread, 36);
  const neededArea = Math.max(options.peripheryCount, 1) * packing * packing;
  const beltOuter = Math.sqrt(beltInner * beltInner + neededArea / Math.PI);
  return { beltInner, beltOuter, spread };
}

export function layoutAsteroidBelt(
  ids: string[],
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  saltFor: (id: string) => number,
) {
  const inner = Math.max(8, innerRadius);
  const outer = Math.max(inner + 48, outerRadius);
  const innerSq = inner * inner;
  const spanSq = outer * outer - innerSq;
  const positions = new Map<string, { x: number; y: number; homeRadius: number }>();

  ids.forEach((id, index) => {
    const salt = saltFor(id);
    const u = (index + 0.4 + ((salt % 19) - 9) / 40) / Math.max(ids.length, 1);
    const radius = Math.sqrt(innerSq + clamp01(u) * spanSq);
    const angle = index * GOLDEN_ANGLE + ((salt % 23) - 11) * 0.045;
    positions.set(id, {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      homeRadius: radius,
    });
  });

  return positions;
}

export function nodeRadius(node: Pick<MapNode, "isMe" | "nodeKind">): number {
  if (node.isMe) return 26;
  if (node.nodeKind === "alumni") return 16;
  if (node.nodeKind === "organization") return 19;
  return 20;
}

function nodeFootprint(radius: number, config: NetworkMapConfig) {
  return radius * 2 + config.collision_padding + config.label_clearance + 24;
}

/** A connection's depth as one the config has settings for. */
const depthOf = (weight: number) => clamp(Math.round(weight), 1, 4) as 1 | 2 | 3 | 4;

export function buildAdjacency(edges: MapEdge[]) {
  const adjacency = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (!adjacency.has(edge.source)) adjacency.set(edge.source, new Set());
    if (!adjacency.has(edge.target)) adjacency.set(edge.target, new Set());
    adjacency.get(edge.source)!.add(edge.target);
    adjacency.get(edge.target)!.add(edge.source);
  }
  return adjacency;
}

function pickHubId(nodes: MapNode[], adjacency: Map<string, Set<string>>) {
  if (nodes.length === 0) return null;
  const me = nodes.find((node) => node.isMe);
  if (me) return me.id;
  return nodes.reduce((best, node) => {
    const degree = adjacency.get(node.id)?.size ?? 0;
    const bestDegree = adjacency.get(best.id)?.size ?? 0;
    return degree > bestDegree ? node : best;
  }).id;
}

export function isolateIdSet(nodes: MapNode[], edges: MapEdge[]) {
  const connectedIds = new Set<string>();
  for (const edge of edges) {
    connectedIds.add(edge.source);
    connectedIds.add(edge.target);
  }
  const hubId = pickHubId(nodes, buildAdjacency(edges));
  const ids = new Set<string>();
  for (const node of nodes) {
    if (!connectedIds.has(node.id) && node.id !== hubId && !node.isMe) {
      ids.add(node.id);
    }
  }
  return ids;
}

export function buildBackboneEdges(edges: MapEdge[], k: number, minWeight: number): MapEdge[] {
  if (edges.length === 0) return [];

  const byPair = new Map<string, MapEdge>();
  for (const edge of edges) {
    if (edge.source === edge.target) continue;
    const key = pairKey(edge.source, edge.target);
    const existing = byPair.get(key);
    if (!existing || edge.weight > existing.weight) {
      byPair.set(key, edge);
    }
  }
  const unique = Array.from(byPair.values());
  const selected = new Set<string>();

  for (const edge of unique) {
    if (edge.weight >= minWeight) {
      selected.add(pairKey(edge.source, edge.target));
    }
  }

  const ends = unique.flatMap((edge) => [
    { id: edge.source, edge },
    { id: edge.target, edge },
  ]);
  const byNode = groupBy(ends, (end) => end.id);

  const limit = Math.max(0, Math.floor(k));
  for (const atNode of byNode.values()) {
    const list = atNode.map((end) => end.edge).sort((a, b) => {
      if (b.weight !== a.weight) return b.weight - a.weight;
      return pairKey(a.source, a.target).localeCompare(pairKey(b.source, b.target));
    });
    for (const edge of list.slice(0, limit)) {
      selected.add(pairKey(edge.source, edge.target));
    }
  }

  return unique.filter((edge) => selected.has(pairKey(edge.source, edge.target)));
}

function buildDegreeMap(edges: MapEdge[]) {
  const degree = new Map<string, number>();
  for (const edge of edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }
  return degree;
}

export function findHubIds(
  nodes: MapNode[],
  edges: MapEdge[],
  config: NetworkMapConfig,
): Set<string> {
  if (!config.exclude_hubs) return new Set();
  const degree = buildDegreeMap(edges);
  let connectedCount = 0;
  for (const node of nodes) {
    if ((degree.get(node.id) ?? 0) > 0) connectedCount += 1;
  }
  if (connectedCount === 0) return new Set();

  const cutoff = config.hub_threshold * connectedCount;
  const hubs = new Set<string>();
  for (const node of nodes) {
    if ((degree.get(node.id) ?? 0) > cutoff) {
      hubs.add(node.id);
    }
  }
  return hubs;
}

export function detectCommunities(
  nodeIds: string[],
  backboneEdges: MapEdge[],
  hubIds: Set<string>,
  rng: () => number,
): Map<string, number> {
  const communities = new Map<string, number>();
  if (nodeIds.length === 0) return communities;

  const graph = new Graph({ type: "undirected", multi: false, allowSelfLoops: false });
  for (const id of nodeIds) {
    if (!hubIds.has(id) && !graph.hasNode(id)) graph.addNode(id);
  }

  for (const edge of backboneEdges) {
    if (hubIds.has(edge.source) || hubIds.has(edge.target)) continue;
    if (!graph.hasNode(edge.source) || !graph.hasNode(edge.target)) continue;
    if (edge.source === edge.target) continue;

    if (graph.hasEdge(edge.source, edge.target)) {
      const existing = graph.getEdgeAttribute(edge.source, edge.target, "weight");
      const nextWeight = typeof existing === "number" ? Math.max(existing, edge.weight) : edge.weight;
      graph.setEdgeAttribute(edge.source, edge.target, "weight", nextWeight);
    } else {
      graph.addEdge(edge.source, edge.target, { weight: edge.weight });
    }
  }

  if (graph.order === 0) return communities;

  try {
    const mapping = louvain(graph, { getEdgeWeight: "weight", rng });
    for (const [nodeId, communityId] of Object.entries(mapping)) {
      communities.set(nodeId, communityId);
    }
  } catch {
    let idx = 0;
    for (const id of graph.nodes()) {
      communities.set(id, idx);
      idx += 1;
    }
  }

  return communities;
}

function dedupeNodes(nodes: MapNode[]): MapNode[] {
  const seen = new Map<string, MapNode>();
  for (const node of nodes) {
    if (!seen.has(node.id)) seen.set(node.id, node);
  }
  return Array.from(seen.values());
}

function createInitialNodes(
  nodes: MapNode[],
  edges: MapEdge[],
  width: number,
  height: number,
  config: NetworkMapConfig,
): SimNode[] {
  const centerX = width / 2;
  const centerY = height / 2;
  const uniqueNodes = dedupeNodes(nodes);
  if (uniqueNodes.length === 0) return [];

  const adjacency = buildAdjacency(edges);
  const isolateIds = isolateIdSet(uniqueNodes, edges);
  const isolates = uniqueNodes
    .filter((n) => isolateIds.has(n.id))
    .sort((a, b) => hashString(a.id) - hashString(b.id) || a.firstName.localeCompare(b.firstName));

  const positions = new Map<string, { x: number; y: number }>();
  const usable = Math.min(width, height) / 2 - 72;
  const isolateFootprint = nodeFootprint(20, config);
  const connected = uniqueNodes
    .filter((n) => !isolateIds.has(n.id))
    .sort((a, b) => {
      const degDelta = (adjacency.get(b.id)?.size ?? 0) - (adjacency.get(a.id)?.size ?? 0);
      return degDelta !== 0 ? degDelta : a.firstName.localeCompare(b.firstName);
    });

  const canvas = Math.min(width, height);
  const distances = Object.values(config.link_distance);
  const avgLinkDist = (distances.reduce((sum, d) => sum + d, 0) / distances.length) * (canvas / 480);
  const spacing = Math.max(nodeFootprint(20, config), avgLinkDist * 0.4);
  const connectedBudget = Math.min(
    usable * 1.25,
    Math.max(96, Math.sqrt(Math.max(connected.length, 1)) * spacing * 0.65),
  );

  connected.forEach((node, index) => {
    const salt = hashString(node.id);
    const point = pointInDisk(index, connected.length, salt, centerX, centerY, connectedBudget * 0.92);
    positions.set(node.id, {
      x: point.x + ((salt % 13) - 6) * 3,
      y: point.y + (((salt >> 4) % 13) - 6) * 3,
    });
  });

  const edgeWeightByPair = new Map<string, number>();
  for (const edge of edges) {
    edgeWeightByPair.set(pairKey(edge.source, edge.target), edge.weight);
  }

  const parentOf = (id: string) => [...(adjacency.get(id) ?? [])][0]!;
  const leaves = connected.map((node) => node.id).filter((id) => adjacency.get(id)?.size === 1);

  for (const [parentId, leafIds] of groupBy(leaves, parentOf)) {
    const parentPos = positions.get(parentId);
    if (!parentPos) continue;
    const baseAngle =
      Math.hypot(parentPos.x - centerX, parentPos.y - centerY) < 1
        ? (hashString(parentId) % 628) / 100
        : Math.atan2(parentPos.y - centerY, parentPos.x - centerX);

    leafIds.sort((a, b) => hashString(a) - hashString(b));
    const fanSpan = Math.min(Math.PI * 0.85, Math.max(0, leafIds.length - 1) * 0.45);
    leafIds.forEach((leafId, index) => {
      const weight = edgeWeightByPair.get(pairKey(leafId, parentId)) ?? 1;
      const distance = config.link_distance[depthOf(weight)] * (canvas / 480);
      const offset = leafIds.length === 1 ? 0 : -fanSpan / 2 + (fanSpan * index) / (leafIds.length - 1);
      const angle = baseAngle + offset;
      positions.set(leafId, {
        x: parentPos.x + Math.cos(angle) * distance,
        y: parentPos.y + Math.sin(angle) * distance,
      });
    });
  }

  const { beltInner, beltOuter } = innerOuterLayout({
    extra: config.disconnected_ring_extra,
    usable,
    peripheryCount: isolates.length,
    footprint: isolateFootprint,
    emptyZone: config.unconnected_empty_zone,
  });
  const belt = layoutAsteroidBelt(
    isolates.map((n) => n.id),
    centerX,
    centerY,
    beltInner,
    beltOuter,
    hashString,
  );
  for (const [id, point] of belt) positions.set(id, point);

  return uniqueNodes.map((node) => {
    const isIsolate = isolateIds.has(node.id);
    const pos = positions.get(node.id) ?? { x: centerX, y: centerY };
    return {
      ...node,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      fx: isIsolate ? pos.x : null,
      fy: isIsolate ? pos.y : null,
      radius: nodeRadius(node),
      homeX: pos.x,
      homeY: pos.y,
      isIsolate,
    };
  });
}

function placeHubsAtNeighborCentroids(
  simNodes: SimNode[],
  edges: MapEdge[],
  hubIds: Set<string>,
  width: number,
  height: number,
) {
  if (hubIds.size === 0) return;
  const nodeById = new Map(simNodes.map((n) => [n.id, n]));
  const adjacency = buildAdjacency(edges);

  for (const hubId of hubIds) {
    const hub = nodeById.get(hubId);
    if (!hub) continue;
    const neighbors = adjacency.get(hubId);
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    if (neighbors) {
      for (const nId of neighbors) {
        if (hubIds.has(nId)) continue;
        const neighbor = nodeById.get(nId);
        if (!neighbor) continue;
        sumX += neighbor.x;
        sumY += neighbor.y;
        count += 1;
      }
    }
    hub.x = count > 0 ? sumX / count : width / 2;
    hub.y = count > 0 ? sumY / count : height / 2;
    hub.vx = 0;
    hub.vy = 0;
    hub.fx = hub.x;
    hub.fy = hub.y;
  }
}

function forceCluster(strength: number, communities: Map<string, number>): Force<SimNode, LayoutLink> {
  let nodes: SimNode[] = [];
  const force = ((alpha: number) => {
    if (strength <= 0 || nodes.length === 0 || communities.size === 0) return;
    const sumX = new Map<number, number>();
    const sumY = new Map<number, number>();
    const counts = new Map<number, number>();

    for (const node of nodes) {
      const cid = communities.get(node.id);
      if (cid === undefined) continue;
      sumX.set(cid, (sumX.get(cid) ?? 0) + node.x);
      sumY.set(cid, (sumY.get(cid) ?? 0) + node.y);
      counts.set(cid, (counts.get(cid) ?? 0) + 1);
    }

    for (const node of nodes) {
      if (node.fx != null) continue;
      const cid = communities.get(node.id);
      if (cid === undefined) continue;
      const count = counts.get(cid) ?? 0;
      if (count < 2) continue;
      node.vx += (((sumX.get(cid) ?? node.x) / count) - node.x) * strength * alpha;
      node.vy += (((sumY.get(cid) ?? node.y) / count) - node.y) * strength * alpha;
    }
  }) as Force<SimNode, LayoutLink>;

  force.initialize = (initNodes) => {
    nodes = initNodes;
  };
  return force;
}

export function computeLayout(
  nodes: MapNode[],
  edges: MapEdge[],
  width: number,
  height: number,
  config: NetworkMapConfig = DEFAULT_NETWORK_MAP_CONFIG,
): NetworkLayoutResult {
  const simNodes = createInitialNodes(nodes, edges, width, height, config);
  const backboneEdges = buildBackboneEdges(edges, config.backbone_k, config.backbone_min_weight);
  const degree = buildDegreeMap(edges);
  const hubIds = findHubIds(simNodes, edges, config);
  const canvas = Math.min(width, height);
  const scale = canvas / 480;
  const seed = layoutSeed(nodes, edges);
  const rng = mulberry32(seed);

  const activeNodes = simNodes.filter((n) => n.fx === null && !hubIds.has(n.id));
  const layoutBackbone = backboneEdges.filter((e) => !hubIds.has(e.source) && !hubIds.has(e.target));
  const links: LayoutLink[] = layoutBackbone.map((e) => ({
    source: e.source,
    target: e.target,
    weight: e.weight,
  }));

  let communities = new Map<string, number>();
  if (config.cluster_strength > 0) {
    communities = detectCommunities(
      activeNodes.map((n) => n.id),
      layoutBackbone,
      hubIds,
      rng,
    );
    const uniqueCommunities = [...new Set(communities.values())];
    const sorted = [...uniqueCommunities].sort((a, b) => a - b);
    const radius = Math.min(width, height) * 0.28;
    const anchors = new Map<number, { x: number; y: number }>();
    sorted.forEach((cid, idx) => {
      if (sorted.length === 1) anchors.set(cid, { x: width / 2, y: height / 2 });
      else {
        const angle = idx * GOLDEN_ANGLE - Math.PI / 2;
        const r = radius * Math.sqrt((idx + 0.5) / sorted.length);
        anchors.set(cid, { x: width / 2 + Math.cos(angle) * r, y: height / 2 + Math.sin(angle) * r });
      }
    });

    for (const node of activeNodes) {
      const cid = communities.get(node.id);
      const anchor = cid === undefined ? undefined : anchors.get(cid);
      if (!anchor) continue;
      const salt = hashString(node.id);
      const jitter = 12 + (salt % 18);
      const angle = (salt % 628) / 100;
      node.x = anchor.x * 0.72 + node.x * 0.28 + Math.cos(angle) * jitter;
      node.y = anchor.y * 0.72 + node.y * 0.28 + Math.sin(angle) * jitter;
    }
  }

  const simulation = forceSimulation<SimNode, LayoutLink>(activeNodes)
    .force(
      "charge",
      forceManyBody<SimNode>()
        .strength((node) => config.charge_strength * Math.sqrt((degree.get(node.id) ?? 0) + 1))
        .distanceMax(config.charge_distance_max * scale),
    )
    .force(
      "link",
      forceLink<SimNode, LayoutLink>(links)
        .id((node) => node.id)
        .distance((link) => config.link_distance[depthOf(link.weight)] * scale)
        .strength((link) => config.link_strength[depthOf(link.weight)]),
    )
    .force(
      "collide",
      forceCollide<SimNode>()
        .radius((node) => node.radius + config.collision_padding)
        .iterations(3),
    )
    .force("x", forceX<SimNode>(width / 2).strength(config.gravity))
    .force("y", forceY<SimNode>(height / 2).strength(config.gravity))
    .force("cluster", forceCluster(config.cluster_strength, communities))
    .alphaDecay(config.alpha_decay)
    .velocityDecay(config.velocity_decay)
    .randomSource(mulberry32(seed ^ 0x9e3779b9))
    .stop();

  const ticks = Math.max(1, Math.floor(config.max_ticks));
  for (let tick = 0; tick < ticks; tick += 1) {
    simulation.tick();
  }

  placeHubsAtNeighborCentroids(simNodes, edges, hubIds, width, height);

  for (const node of simNodes) {
    node.homeX = node.x;
    node.homeY = node.y;
    node.vx = 0;
    node.vy = 0;
  }

  return { nodes: simNodes, simulation, backboneEdges, hubIds, communities };
}

export function captureHomes(nodes: SimNode[]) {
  for (const node of nodes) {
    node.homeX = node.x;
    node.homeY = node.y;
  }
}

export function applyAmbientFloat(nodes: SimNode[], timeMs: number) {
  for (const node of nodes) {
    if (node.fx !== null) continue;
    const seed = hashString(node.id);
    const phase = (timeMs / 3000 + seed * 0.001) % (Math.PI * 2);
    const phase2 = (timeMs / 4200 + seed * 0.0013) % (Math.PI * 2);
    node.x = node.homeX + Math.sin(phase) * 1.5;
    node.y = node.homeY + Math.cos(phase2) * 1.5;
  }
}

