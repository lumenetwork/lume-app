import { expect, test } from "vitest";

import type { AuthEvent } from "~/lib/auth-events.server";
import type { Db } from "~/lib/db.server";
import { addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { createTestContext, postTo } from "~/lib/test-services";
import { getViewerAccess } from "~/lib/viewer-access.server";
import { action } from "./claim";

describeDb("the link old members are sent, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();
  const email = "claims-later@example.org";

  /** Follows the link as whoever is signed in, giving where it leads and what it records. */
  async function follow(sql: Db, viewerId?: string) {
    const events: AuthEvent[] = [];
    const access = viewerId ? await getViewerAccess(sql, { userId: viewerId, email }) : undefined;
    const services = { recordAuthEvent: async (event: AuthEvent) => void events.push(event) };
    const { context } = createTestContext({ sql, viewerId, email, access, services });
    return { ...(await postTo(action, { email }, { context })), events };
  }

  test("a member whose record was added after they signed in claims it, once", async () => {
    await inRolledBackTransaction(async (sql) => {
      const userId = await addMember(sql, email);
      await sql`insert into public.user_archive (legacy_id, email, display_name) values ('claim-link', ${email}, 'Rae')`;
      expect(await follow(sql, userId)).toMatchObject({ status: 303, location: "/welcome", events: [{ kind: "claim", outcome: "succeeded" }] });
      expect(await sql`select claimed_by_user_id as by from public.user_archive where legacy_id = 'claim-link'`).toEqual([{ by: userId }]);
      expect(await follow(sql, userId)).toMatchObject({ status: 303, location: "/welcome/profile", events: [] });
    });
  });

  test("a visitor goes to sign in with their email filled in, and the visit is counted", async () => {
    await inRolledBackTransaction(async (sql) => {
      expect(await follow(sql)).toMatchObject({
        status: 303,
        location: "/sign-in?email=claims-later%40example.org",
        events: [{ kind: "claim_link", outcome: "succeeded", email }],
      });
    });
  });
});
