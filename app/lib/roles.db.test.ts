import { expect, test } from "vitest";

import type { Db } from "./db.server";
import { isOnlyAdmin } from "./deactivation.server";
import { getUserRoles, listActiveMembersAdminStatus, listRecentRoleChanges, setAdminRole } from "./roles.server";
import { addMember, connectTestDb, describeDb } from "./test-db";
import { getViewerAccess } from "./viewer-access.server";

describeDb("granting and removing Admin against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  const member = (tx: Db, email: string, status: "active" | "pending" = "active") =>
    addMember(tx, email, { displayName: email.split("@")[0], status });

  // Other admins may exist in the local database; these tests count only their own members.
  const adminsAmong = async (tx: Db, ids: string[]) =>
    (await listActiveMembersAdminStatus(tx)).filter((m) => ids.includes(m.id) && m.isAdmin).map((m) => m.id);

  test("an Admin grants Admin, then removes it from another Admin with a reason", async () => {
    await inRolledBackTransaction(async (tx) => {
      await tx`delete from public.user_roles where role_key = 'admin'`;
      const ada = await member(tx, "ada-roles@example.org");
      const bo = await member(tx, "bo-roles@example.org");
      await tx`insert into public.user_roles (profile_id, role_key) values (${ada}, 'admin')`;

      expect(await setAdminRole(tx, { profileId: bo, admin: true, by: ada })).toEqual({ ok: true });
      expect(await adminsAmong(tx, [ada, bo])).toEqual(expect.arrayContaining([ada, bo]));

      expect(await setAdminRole(tx, { profileId: ada, admin: false, by: bo, reason: "" })).toEqual({
        ok: false,
        problem: "Say why you're removing this role.",
      });
      expect(await setAdminRole(tx, { profileId: ada, admin: false, by: bo, reason: "Rotating off" })).toEqual({
        ok: true,
      });
      expect(await adminsAmong(tx, [ada, bo])).toEqual([bo]);

      const log = await tx`
        select action, actor_id, reason from public.role_audit_log
        where profile_id = ${ada} and role_key = 'admin'
      `;
      expect(log).toEqual([{ action: "removed", actor_id: bo, reason: "Rotating off" }]);

      // Both changes share the transaction's timestamp, so compare them as a set.
      const recent = (await listRecentRoleChanges(tx)).filter((c) => ["ada-roles", "bo-roles"].includes(c.memberName!));
      expect(recent).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ memberName: "bo-roles", roleName: "Admin", action: "granted", actorName: "ada-roles" }),
          expect.objectContaining({ memberName: "ada-roles", roleName: "Admin", action: "removed", actorName: "bo-roles", reason: "Rotating off" }),
        ]),
      );
      expect(recent).toHaveLength(2);
    });
  });

  test("another role doesn't make someone an Admin, and outlasts being one", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ada = await member(tx, "ada-roles@example.org");
      const bo = await member(tx, "bo-roles@example.org");
      await tx`insert into public.user_roles (profile_id, role_key) values (${ada}, 'admin'), (${bo}, 'tech_steward')`;
      expect(await adminsAmong(tx, [ada, bo])).toEqual([ada]);
      expect(await getViewerAccess(tx, { userId: bo, email: "bo-roles@example.org" })).toMatchObject({ isAdmin: false });

      await setAdminRole(tx, { profileId: bo, admin: true, by: ada });
      expect(await getViewerAccess(tx, { userId: bo, email: "bo-roles@example.org" })).toMatchObject({ isAdmin: true });
      await setAdminRole(tx, { profileId: bo, admin: false, by: ada, reason: "Rotating off" });
      expect(await getUserRoles(tx, bo)).toEqual(["tech_steward"]);
    });
  });

  test("the last active Admin can't be removed, and a pending account can't be granted it", async () => {
    await inRolledBackTransaction(async (tx) => {
      await tx`delete from public.user_roles where role_key = 'admin'`;
      const ada = await member(tx, "ada-roles@example.org");
      const pending = await member(tx, "pending-roles@example.org", "pending");
      await tx`insert into public.user_roles (profile_id, role_key) values (${ada}, 'admin')`;

      // One who's been deactivated since doesn't count.
      const gone = await addMember(tx, "gone-roles@example.org", { status: "deactivated" });
      await tx`insert into public.user_roles (profile_id, role_key) values (${gone}, 'admin')`;

      expect(await setAdminRole(tx, { profileId: ada, admin: false, by: ada, reason: "Done" })).toMatchObject({
        ok: false,
      });
      expect(await isOnlyAdmin(tx, ada)).toBe(true);
      expect(await setAdminRole(tx, { profileId: pending, admin: true, by: ada })).toEqual({
        ok: false,
        problem: "Only active members can be made Admin.",
      });
    });
  });
});
