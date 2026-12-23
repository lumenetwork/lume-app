import { expect, expectTypeOf, test } from "vitest";

import { pick } from "./pick";

test("picks a key from whichever answer came back", () => {
  type Answer = { error: string; status?: undefined } | { saved: true };
  const failed = { error: "No." } as Answer | undefined;
  const saved = { saved: true } as Answer | undefined;
  expect([pick(failed, "error"), pick(saved, "error"), pick(undefined as Answer | undefined, "error")]).toEqual(["No.", undefined, undefined]);
  expectTypeOf(pick(failed, "error")).toEqualTypeOf<string | undefined>();
  expectTypeOf(pick(failed, "saved")).toEqualTypeOf<true | undefined>();
});
