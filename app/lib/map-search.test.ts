import { describe, expect, test } from "vitest";

import { matchingNodeIds } from "./map-search";
import type { MapNode } from "./network-map-layout";

const node = (id: string, changes: Partial<MapNode>): MapNode => ({
  id,
  nodeKind: "member",
  name: id,
  firstName: id,
  avatarSrc: null,
  tags: [],
  location: "",
  countryCode: null,
  isMe: false,
  ...changes,
});

const nodes = [
  node("ada", { name: "Ada Lovelace", tags: ["Integral"], location: "Calgary", countryCode: "CA" }),
  node("bo", { name: "Bo Diaz", tags: ["Sociocracy"], location: "Oakland", countryCode: "US" }),
];
const find = (filters: { query?: string; tag?: string; place?: string }) => {
  const ids = matchingNodeIds(nodes, { query: "", tag: "", place: "", ...filters });
  return ids && [...ids];
};

describe("highlighting the Network Map", () => {
  test("nothing is highlighted until a filter is used", () => {
    expect(find({ query: "  " })).toBeNull();
    expect(find({ query: "nobody" })).toEqual([]);
  });

  test("filters by name or tag, by one tag, and by both together", () => {
    expect(find({ query: "LOVE" })).toEqual(["ada"]);
    expect(find({ query: "socio" })).toEqual(["bo"]);
    expect(find({ tag: "Integral" })).toEqual(["ada"]);
    expect(find({ tag: "Integral", query: "bo" })).toEqual([]);
  });

  test("finds names whether or not their accents are typed", () => {
    expect([...matchingNodeIds([node("zoe", { name: "Zoë" })], { query: "zoe", tag: "", place: "" })!]).toEqual(["zoe"]);
  });

  test("filters by region and by country name", () => {
    expect(find({ place: "Bay Area" })).toEqual(["bo"]);
    expect(find({ place: "Canada" })).toEqual(["ada"]);
  });
});
