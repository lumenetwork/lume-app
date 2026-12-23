import { expect, test } from "vitest";

import { deactivateAccount, isOnlyAdmin } from "./deactivation.server";
import { getUserRoles } from "./roles.server";
import { addMember, connectTestDb, describeDb } from "./test-db";

describeDb("deactivating an account against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("a member closes their own account, losing their roles with an audit entry", async () => {
    await inRolledBackTransaction(async (tx) => {
      const id = await addMember(tx, "leaving@example.org");
      await tx`insert into public.user_roles (profile_id, role_key) values (${id}, 'tech_steward')`;

      expect(await deactivateAccount(tx, { profileId: id, by: id })).toEqual({ ok: true });

      const [profile] = await tx`
        select status, deactivated_by, deactivated_at is not null as dated from public.profiles where id = ${id}
      `;
      expect(profile).toEqual({ status: "deactivated", deactivated_by: id, dated: true });
      expect(await getUserRoles(tx, id)).toEqual([]);
      expect(await tx`select action, reason from public.role_audit_log where profile_id = ${id}`).toEqual([
        { action: "removed", reason: "Account was deactivated" },
      ]);

      expect(await deactivateAccount(tx, { profileId: id, by: id })).toMatchObject({ ok: false });
    });
  });

  test("the only active Admin can't close their account until someone else is one", async () => {
    await inRolledBackTransaction(async (tx) => {
      await tx`delete from public.user_roles where role_key = 'admin'`;
      const ada = await addMember(tx, "ada-leaving@example.org");
      const bo = await addMember(tx, "bo-staying@example.org");
      await tx`insert into public.user_roles (profile_id, role_key) values (${ada}, 'admin')`;

      expect(await isOnlyAdmin(tx, ada)).toBe(true);
      expect(await isOnlyAdmin(tx, bo)).toBe(false);
      expect(await deactivateAccount(tx, { profileId: ada, by: ada })).toMatchObject({ ok: false });
      expect(await tx`select status from public.profiles where id = ${ada}`).toEqual([{ status: "active" }]);

      await tx`insert into public.user_roles (profile_id, role_key) values (${bo}, 'admin')`;
      expect(await isOnlyAdmin(tx, ada)).toBe(false);
      expect(await deactivateAccount(tx, { profileId: ada, by: ada })).toEqual({ ok: true });
    });
  });
});
