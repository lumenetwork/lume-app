import type { MiddlewareFunction } from "react-router";
import { describe, expect, test } from "vitest";

import type { ViewerAccess } from "~/context";
import { createQueryStub } from "../lib/test-query-stub";
import { ACTIVE_MEMBER, createTestContext, outcomeOf } from "../lib/test-services";
import { requireActiveMember, requireAdmin, requireOnboardedMember } from "./guards.server";

/** Where a guard sends someone, the status it refuses them with, or "in". */
async function pass(guard: MiddlewareFunction<Response>, access?: ViewerAccess) {
  const { context } = createTestContext({ ...(access && { viewerId: "id", access }), sql: createQueryStub().db });
  const args = { context } as unknown as Parameters<typeof guard>[0];
  const result = await outcomeOf(() => guard(args, async () => new Response()));
  if (result instanceof Error) throw result;
  return result instanceof Response ? (result.headers.get("Location") ?? result.status) : "in";
}

const deactivated: ViewerAccess = { ...ACTIVE_MEMBER, status: "deactivated", nextWelcomePath: "/deactivated" };
const pending: ViewerAccess = { ...ACTIVE_MEMBER, status: "pending", nextWelcomePath: "/pending" };
const unclaimed: ViewerAccess = { ...ACTIVE_MEMBER, hasUnclaimedArchive: true, nextWelcomePath: "/claim" };
const inWelcome: ViewerAccess = { ...ACTIVE_MEMBER, nextWelcomePath: "/welcome/profile" };
const admin: ViewerAccess = { ...ACTIVE_MEMBER, isAdmin: true };

describe("route guards", () => {
  test("active members get in, and everyone else goes to where they stand", async () => {
    const outcomes = [];
    for (const access of [undefined, deactivated, pending, unclaimed, inWelcome, ACTIVE_MEMBER]) {
      outcomes.push([await pass(requireActiveMember, access), await pass(requireOnboardedMember, access)]);
    }
    expect(outcomes).toEqual([
      ["/sign-in", "/sign-in"],
      ["/deactivated", "/deactivated"],
      ["/pending", "/pending"],
      ["/claim", "/claim"],
      ["in", "/welcome/profile"],
      ["in", "in"],
    ]);
  });

  test("only Admins get into the admin pages, which don't exist for anyone else", async () => {
    expect(await pass(requireAdmin)).toBe("/sign-in");
    expect(await pass(requireAdmin, ACTIVE_MEMBER)).toBe(404);
    expect(await pass(requireAdmin, admin)).toBe("in");
  });
});
