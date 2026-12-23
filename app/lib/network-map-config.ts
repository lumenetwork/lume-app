/** Configuration and color tokens for the force-directed Lume Network Map. */

/** A setting for each connection depth. */
type ByDepth = Record<1 | 2 | 3 | 4, number>;

export type NetworkMapConfig = {
  charge_strength: number;
  charge_distance_max: number;
  gravity: number;
  alpha_decay: number;
  velocity_decay: number;
  max_ticks: number;
  link_distance: ByDepth;
  link_strength: ByDepth;
  collision_padding: number;
  label_clearance: number;
  disconnected_ring_extra: number;
  unconnected_empty_zone: number;
  backbone_k: number;
  backbone_min_weight: number;
  exclude_hubs: boolean;
  hub_threshold: number;
  cluster_strength: number;
};

export const DEFAULT_NETWORK_MAP_CONFIG: NetworkMapConfig = {
  charge_strength: -250,
  charge_distance_max: 500,
  gravity: 0.04,
  alpha_decay: 0.02,
  velocity_decay: 0.4,
  max_ticks: 400,
  link_distance: { 1: 160, 2: 130, 3: 100, 4: 75 },
  link_strength: { 1: 0.15, 2: 0.3, 3: 0.5, 4: 0.7 },
  collision_padding: 14,
  label_clearance: 28,
  disconnected_ring_extra: 160,
  unconnected_empty_zone: 120,
  backbone_k: 4,
  backbone_min_weight: 3,
  exclude_hubs: true,
  hub_threshold: 0.35,
  cluster_strength: 0.12,
};

export const NODE_RING = {
  you: "#25382e",
  member: "#43934a",
  alumni: "#94a3b8",
  organization: "#d97706",
  highlight: "#0c4da2",
} as const;

/** Behind the initials of someone, or an organization, without a picture. */
export const NODE_FILL = { member: "#b2a9ff", alumni: "#e9e9ed", organization: "#fff27c" } as const;

export const CONNECTION_STRENGTH_PALETTE = {
  member: {
    1: "#a7d7ab",
    2: "#6db775",
    3: "#43934a",
    4: "#25382e",
  },
  org: {
    1: "#fdba74",
    2: "#fb923c",
    3: "#f97316",
    4: "#c2410c",
  },
} as const;

export function connectionEdgeColor(isOrgConnection: boolean, weight: number): string {
  const palette = isOrgConnection
    ? CONNECTION_STRENGTH_PALETTE.org
    : CONNECTION_STRENGTH_PALETTE.member;
  const clamped = Math.max(1, Math.min(4, Math.round(weight || 1))) as 1 | 2 | 3 | 4;
  return palette[clamped];
}
