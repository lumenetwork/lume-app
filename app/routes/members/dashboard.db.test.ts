import { expect, test } from "vitest";

import { grantMembership } from "~/lib/membership.server";
import { addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { createTestContext } from "~/lib/test-services";
import { loader } from "./dashboard";

describeDb("the members' dashboard, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("greets the member with their membership, roles and when they first joined", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "dashboard@example.org", { firstName: "Dee", displayName: "" });
      const { context } = createTestContext({ viewerId, sql });
      const load = () => loader({ context, request: new Request("https://lumenetwork.org/dashboard") } as never);

      expect(await load()).toMatchObject({ displayName: "Dee", membershipEndsAt: null, roles: [], returning: false, firstJoinedYear: null });

      await grantMembership(sql, viewerId);
      await sql`insert into public.membership_periods (profile_id, ends_at, kind) values (${viewerId}, '2099-05-06', 'annual_contribution')`;
      await sql`insert into public.user_roles (profile_id, role_key) values (${viewerId}, 'tech_steward')`;
      await sql`update public.profiles set joined_at = '2015-03-01' where id = ${viewerId}`;
      await sql`
        insert into public.user_archive (legacy_id, email, display_name, claimed_by_user_id)
        values ('dashboard-test', 'dashboard@example.org', 'Dee', ${viewerId})
      `;
      expect(await load()).toMatchObject({
        membershipEndsAt: "2099-05-06",
        roles: ["tech_steward"],
        returning: true,
        firstJoinedYear: "2015",
      });
    });
  });
});
