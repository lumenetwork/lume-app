import { describe, expect, test } from "vitest";

import { DEFAULT_NETWORK_MAP_CONFIG } from "./network-map-config";
import {
  buildBackboneEdges,
  computeLayout,
  findHubIds,
  isolateIdSet,
  type MapEdge,
  type MapNode,
} from "./network-map-layout";

function memberNode(id: string, isMe = false): MapNode {
  return {
    id,
    nodeKind: "member",
    name: `Member ${id}`,
    firstName: id,
    avatarSrc: null,
    tags: [],
    location: "",
    countryCode: null,
    isMe,
  };
}

describe("network-map-layout (NET-1)", () => {
  test("produces deterministic coordinates across repeated computeLayout calls", () => {
    const nodes = [
      memberNode("n1", true),
      memberNode("n2"),
      memberNode("n3"),
      memberNode("iso"),
    ];
    const edges: MapEdge[] = [
      { source: "n1", target: "n2", weight: 3, reason: "Research" },
      { source: "n2", target: "n3", weight: 2, reason: "Cohort" },
    ];

    const run1 = computeLayout(nodes, edges, 900, 620);
    const run2 = computeLayout(nodes, edges, 900, 620);
    expect(run1.nodes.map((n) => [n.id, n.x, n.y])).toEqual(
      run2.nodes.map((n) => [n.id, n.x, n.y]),
    );
    expect(run1.nodes.find((n) => n.id === "iso")?.isIsolate).toBe(true);
  });

  test("retains top-K and minWeight edges in backbone filter", () => {
    const edges: MapEdge[] = [
      { source: "a", target: "b", weight: 1, reason: "" },
      { source: "a", target: "c", weight: 2, reason: "" },
      { source: "a", target: "d", weight: 4, reason: "" },
      { source: "a", target: "e", weight: 3, reason: "" },
    ];
    const backbone = buildBackboneEdges(edges, 1, 3);
    expect(backbone.map((e) => e.target).sort()).toEqual(["b", "c", "d", "e"]);
  });

  test("identifies high-degree hubs and assigns unconnected nodes to isolate belt", () => {
    const nodes = [
      memberNode("hub"),
      memberNode("a"),
      memberNode("b"),
      memberNode("c"),
      memberNode("alone"),
    ];
    const edges: MapEdge[] = [
      { source: "hub", target: "a", weight: 2, reason: "" },
      { source: "hub", target: "b", weight: 2, reason: "" },
      { source: "hub", target: "c", weight: 2, reason: "" },
    ];
    expect(findHubIds(nodes, edges, DEFAULT_NETWORK_MAP_CONFIG)).toEqual(new Set(["hub"]));
    expect(isolateIdSet(nodes, edges)).toEqual(new Set(["alone"]));
  });
});
