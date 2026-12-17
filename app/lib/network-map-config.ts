/** Configuration and color tokens for the force-directed Lume Network Map. */

export type IsolatePosition = { nx: number; ny: number };

export type NetworkMapConfig = {
  charge_strength: number;
  charge_distance_max: number;
  gravity: number;
  alpha_decay: number;
  velocity_decay: number;
  max_ticks: number;
  link_distance_1: number;
  link_distance_2: number;
  link_distance_3: number;
  link_distance_4: number;
  link_strength_1: number;
  link_strength_2: number;
  link_strength_3: number;
  link_strength_4: number;
  collision_padding: number;
  label_clearance: number;
  disconnected_ring_extra: number;
  unconnected_empty_zone: number;
  backbone_k: number;
  backbone_min_weight: number;
  exclude_hubs: boolean;
  hub_threshold: number;
  cluster_strength: number;
  isolate_positions: Record<string, IsolatePosition>;
};

export const DEFAULT_NETWORK_MAP_CONFIG: NetworkMapConfig = {
  charge_strength: -250,
  charge_distance_max: 500,
  gravity: 0.04,
  alpha_decay: 0.02,
  velocity_decay: 0.4,
  max_ticks: 400,
  link_distance_1: 160,
  link_distance_2: 130,
  link_distance_3: 100,
  link_distance_4: 75,
  link_strength_1: 0.15,
  link_strength_2: 0.3,
  link_strength_3: 0.5,
  link_strength_4: 0.7,
  collision_padding: 14,
  label_clearance: 28,
  disconnected_ring_extra: 160,
  unconnected_empty_zone: 120,
  backbone_k: 4,
  backbone_min_weight: 3,
  exclude_hubs: true,
  hub_threshold: 0.35,
  cluster_strength: 0.12,
  isolate_positions: {},
};

export const NODE_RING = {
  you: "#25382e",
  member: "#43934a",
  alumni: "#94a3b8",
  organization: "#d97706",
  highlight: "#0c4da2",
  muted: "#e2e8f0",
} as const;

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
