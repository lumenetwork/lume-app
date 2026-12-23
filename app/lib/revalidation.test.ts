import { expect, test } from "vitest";

import { unlessOnlyQueryChanged } from "./revalidation";

test("only a change of query string alone keeps the data already loaded", () => {
  const reloads = (from: string, to: string, formMethod?: "POST") =>
    unlessOnlyQueryChanged({
      currentUrl: new URL(from, "https://lumenetwork.org"),
      nextUrl: new URL(to, "https://lumenetwork.org"),
      formMethod,
      defaultShouldRevalidate: true,
    } as Parameters<typeof unlessOnlyQueryChanged>[0]);
  expect(reloads("/directory", "/directory?selected=1")).toBe(false);
  expect(reloads("/directory", "/directory?selected=1", "POST")).toBe(true);
  expect(reloads("/members/1", "/members/2")).toBe(true);
  // Clicking the page's own link again asks for it afresh.
  expect(reloads("/directory", "/directory")).toBe(true);
});
