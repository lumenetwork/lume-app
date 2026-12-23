import { expect, test } from "vitest";

import { groupBy } from "./group-by";

test("groups items by key, keeping their order", () => {
  expect([...groupBy(["apple", "bean", "avocado"], (word) => word[0])]).toEqual([
    ["a", ["apple", "avocado"]],
    ["b", ["bean"]],
  ]);
});
