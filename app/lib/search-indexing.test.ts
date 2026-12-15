import { describe, expect, test } from "vitest";

import { robotsTagFor } from "./search-indexing";

const noindex = "noindex, nofollow";

describe("robotsTagFor", () => {
  test.each([
    "https://lumenetwork.org/",
    "https://www.lumenetwork.org/",
    "https://lumenetwork.org/about?ref=newsletter#founders",
    "http://www.lumenetwork.org/events",
  ])("lets search engines list %s", (url) => {
    expect(robotsTagFor(new URL(url))).toBeNull();
  });

  test("matches the domain whatever its case, since URL lowercases hostnames", () => {
    expect(robotsTagFor(new URL("https://WWW.LumeNetwork.ORG/"))).toBeNull();
  });

  test.each([
    ["the workers.dev address", "https://lume-app.lumenetwork.workers.dev/"],
    ["a version preview", "https://1a2b3c4d-lume-app.lumenetwork.workers.dev/about"],
    ["local development", "http://localhost:5173/"],
    ["a loopback address", "http://127.0.0.1:8787/"],
  ])("keeps %s out of search results", (_name, url) => {
    expect(robotsTagFor(new URL(url))).toBe(noindex);
  });

  test.each([
    ["another subdomain", "https://staging.lumenetwork.org/"],
    ["a domain that ends with the name", "https://notlumenetwork.org/"],
    ["a domain that starts with the name", "https://lumenetwork.org.example.com/"],
    ["the name in the path", "https://example.com/lumenetwork.org"],
  ])("keeps %s out of search results", (_name, url) => {
    expect(robotsTagFor(new URL(url))).toBe(noindex);
  });
});
