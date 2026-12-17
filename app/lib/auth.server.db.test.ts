import { describe, expect, test } from "vitest";

import { getViewerAccess, resolvePostSignIn } from "./auth.server";
import type { Db } from "./db.server";
import { connectTestDb, testDbReachable } from "./test-db";

const describeDb = (await testDbReachable()) ? describe : describe.skip;

describeDb("sign-in routing for returning members (M2)", () => {
  const { inRolledBackTransaction } = connectTestDb();

  /** `resolvePostSignIn` opens its own transactions; inside the test's, they become savepoints. */
  function nested(tx: Db): Db {
    return new Proxy(tx, {
      get(target, prop) {
        if (prop === "begin") {
          return (work: (inner: Db) => Promise<unknown>) =>
            (target as unknown as { savepoint: (w: typeof work) => Promise<unknown> }).savepoint(work);
        }
        return Reflect.get(target, prop);
      },
    });
  }

  async function authUser(tx: Db, email: string) {
    const [user] = await tx<{ id: string }[]>`
      insert into auth.users (id, email, aud, role)
      values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated')
      returning id
    `;
    return { id: user!.id, email };
  }

  test("a claim sign-in with an email outside the archive stays on /claim", async () => {
    await inRolledBackTransaction(async (tx) => {
      const user = await authUser(tx, "not-archived@example.org");
      expect(await resolvePostSignIn(nested(tx), user, { claimIntent: true })).toBe("/claim");
      expect(await resolvePostSignIn(nested(tx), user)).toBe(
        "/sign-up?email=not-archived%40example.org",
      );
    });
  });

  test("a claim sign-in with an archived email still reaches /claim", async () => {
    await inRolledBackTransaction(async (tx) => {
      await tx`
        insert into public.user_archive (legacy_id, email, display_name)
        values ('claim-test-1', 'returning@example.org', 'Returning Member')
      `;
      const user = await authUser(tx, "Returning@Example.org");
      expect(await resolvePostSignIn(nested(tx), user, { claimIntent: true })).toBe("/claim");
      const access = await getViewerAccess(tx, { userId: user.id, email: user.email });
      expect(access.hasUnclaimedArchive).toBe(true);
    });
  });

  test("an active member signing in through /claim goes to their next step, not /claim", async () => {
    await inRolledBackTransaction(async (tx) => {
      const user = await authUser(tx, "active-member@example.org");
      await tx`
        insert into public.profiles (id, email, status)
        values (${user.id}, ${user.email}, 'active')
      `;
      expect(await resolvePostSignIn(nested(tx), user, { claimIntent: true })).toBe(
        "/welcome/agreements",
      );
    });
  });

  test("a verified email with no profile is sent to /sign-up, never the review page", async () => {
    await inRolledBackTransaction(async (tx) => {
      const user = await authUser(tx, "no-profile@example.org");
      const access = await getViewerAccess(tx, { userId: user.id, email: user.email });
      expect(access.nextWelcomePath).toBe("/sign-up");
    });
  });
});
