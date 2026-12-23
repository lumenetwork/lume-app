import { expect, test } from "vitest";

import type { Db } from "./db.server";
import { createInvite, getValidInviteByCode, listInvitesForCreator, revokeInvite } from "./invites.server";
import { resolvePostSignIn } from "./post-sign-in.server";
import { addAuthUser, addMember, connectTestDb, describeDb } from "./test-db";

describeDb("inviting someone, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  async function invite(tx: Db, inviterStrength: 1 | 2 | 3 | 4 | null = null) {
    const inviterId = await addMember(tx, "inviter@example.org", { displayName: "Ivy Inviter" });
    const created = await createInvite(tx, { createdBy: inviterId, note: "Come join us", inviterStrength });
    if (!created.ok) throw new Error(created.error);
    return { inviterId, code: created.code };
  }

  test("an open invite can be read by its code, however it's typed, and shows who sent it", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { inviterId, code } = await invite(tx, 3);
      expect(await getValidInviteByCode(tx, ` ${code.toLowerCase().slice(0, 5)}-${code.slice(5)} `)).toMatchObject({
        code,
        inviterId,
        inviterName: "Ivy Inviter",
        note: "Come join us",
        inviterStrength: 3,
      });
      expect(await getValidInviteByCode(tx, "nonsense")).toBeNull();
      expect(await listInvitesForCreator(tx, inviterId)).toMatchObject([
        { code, status: "active", redeemedByName: null },
      ]);
    });
  });

  test("an invite from someone with no name set doesn't give away their email", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { inviterId, code } = await invite(tx);
      await tx`update public.profiles set display_name = '', first_name = '', last_name = '' where id = ${inviterId}`;
      expect((await getValidInviteByCode(tx, code))!.inviterName).toBe("Lume member");
    });
  });

  test("only its sender can revoke an invite, once, and then it no longer works", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { inviterId, code } = await invite(tx);
      const other = await addMember(tx, "other@example.org");
      const inviteId = (await getValidInviteByCode(tx, code))!.id;

      expect(await revokeInvite(tx, { inviteId, creatorId: other })).toBe(false);
      expect(await revokeInvite(tx, { inviteId, creatorId: inviterId })).toBe(true);
      expect(await revokeInvite(tx, { inviteId, creatorId: inviterId })).toBe(false);
      expect(await getValidInviteByCode(tx, code)).toBeNull();
      expect(await listInvitesForCreator(tx, inviterId)).toMatchObject([{ status: "revoked" }]);
    });
  });

  test("a member can have 50 open invites at a time", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { inviterId, code } = await invite(tx);
      await tx`
        insert into public.invites (code, created_by, expires_at)
        select 'CAPTEST' || lpad(n::text, 3, '0'), ${inviterId}, now() + interval '1 day' from generate_series(1, 49) n
      `;
      expect(await createInvite(tx, { createdBy: inviterId, note: "One more", inviterStrength: null })).toMatchObject({
        ok: false,
      });
      await revokeInvite(tx, { inviteId: (await getValidInviteByCode(tx, code))!.id, creatorId: inviterId });
      expect(await createInvite(tx, { createdBy: inviterId, note: "One more", inviterStrength: null })).toMatchObject({
        ok: true,
      });
    });
  });

  test("signing in with an invite activates the newcomer, connects them to its sender, and uses it up", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { inviterId, code } = await invite(tx, 4);
      const email = "newcomer@example.org";
      const userId = await addAuthUser(tx, email);

      const next = await resolvePostSignIn(
        tx,
        { id: userId, email, user_metadata: { given_name: " Nia ", family_name: "Newcomer" } },
        { inviteCode: code },
      );
      expect(next).toBe("/welcome");

      expect(
        await tx`
          select display_name, status, activation_source, joined_at is not null as joined
          from public.profiles where id = ${userId}
        `,
      ).toEqual([{ display_name: "Nia Newcomer", status: "active", activation_source: "member_invite", joined: true }]);
      expect(await tx`select 1 from public.member_preferences where profile_id = ${userId}`).toHaveLength(1);
      expect(
        await tx`
          select kind, ends_at > now() + interval '364 days' as a_year from public.membership_periods
          where profile_id = ${userId}
        `,
      ).toEqual([{ kind: "complimentary_relaunch", a_year: true }]);
      expect(
        await tx`select strength, origin from public.connections where source_profile_id = ${inviterId} and target_profile_id = ${userId}`,
      ).toEqual([{ strength: 4, origin: "invite" }]);
      expect(await listInvitesForCreator(tx, inviterId)).toMatchObject([
        { status: "redeemed", redeemedByName: "Nia Newcomer" },
      ]);

      // A second person can't use it.
      const lateId = await addAuthUser(tx, "late@example.org");
      expect(await resolvePostSignIn(tx, { id: lateId, email: "late@example.org" }, { inviteCode: code })).toBe(
        "/unrecognized-email",
      );
    });
  });

  test("a member who opens an invite, even their own, leaves it for whoever it's for", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { inviterId, code } = await invite(tx);
      const terms = () => tx`select ends_at from public.membership_periods where profile_id = ${inviterId}`;
      await tx`
        insert into public.membership_periods (profile_id, ends_at, kind)
        values (${inviterId}, now() + interval '1 month', 'complimentary_relaunch')
      `;
      const before = await terms();
      const next = await resolvePostSignIn(tx, { id: inviterId, email: "inviter@example.org" }, { inviteCode: code });
      expect(next).toBe("/welcome/profile");
      expect(await terms()).toEqual(before);
      expect(await getValidInviteByCode(tx, code)).not.toBeNull();
    });
  });

  test("an applicant who's invited meanwhile isn't left waiting for review", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { code } = await invite(tx);
      const email = "applied@example.org";
      const id = await addMember(tx, email, { status: "pending" });
      await tx`
        insert into public.applications (profile_id, introduction, location, country_code)
        values (${id}, 'Hello there, I would like to join.', 'Seattle', 'US')
      `;
      expect(await resolvePostSignIn(tx, { id, email }, { inviteCode: code })).toBe("/welcome");
      expect(await tx`select status, review_note from public.applications where profile_id = ${id}`).toEqual([
        { status: "approved", review_note: "Approved by accepting an invite" },
      ]);
    });
  });

  test.each([
    ["was revoked", (tx: Db) => tx`update public.invites set revoked_at = now()`],
    ["has expired", (tx: Db) => tx`update public.invites set expires_at = now() - interval '1 minute'`],
    ["came from someone since deactivated", (tx: Db) => tx`update public.profiles set status = 'deactivated' where email = 'inviter@example.org'`],
  ])("an invite that %s lets no one in, even once its link was opened", async (_, close) => {
    await inRolledBackTransaction(async (tx) => {
      const { code } = await invite(tx);
      const email = "too-late@example.org";
      const id = await addAuthUser(tx, email);
      await close(tx);
      expect(await getValidInviteByCode(tx, code)).toBeNull();
      expect(await resolvePostSignIn(tx, { id, email }, { inviteCode: code })).toBe("/unrecognized-email");
      expect(await tx`select 1 from public.profiles where id = ${id}`).toEqual([]);
      expect(await tx`select 1 from public.membership_periods where profile_id = ${id}`).toEqual([]);
    });
  });

  test("a deactivated account can't come back with an invite", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { code } = await invite(tx);
      const id = await addMember(tx, "gone@example.org", { status: "deactivated" });
      expect(await resolvePostSignIn(tx, { id, email: "gone@example.org" }, { inviteCode: code })).toBe("/deactivated");
      expect(await getValidInviteByCode(tx, code)).not.toBeNull();
    });
  });
});

describeDb("where a sign-in leads, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("follows the member's progress through the welcome steps", async () => {
    await inRolledBackTransaction(async (tx) => {
      const email = "progress@example.org";
      const id = await addMember(tx, email);
      const next = () => resolvePostSignIn(tx, { id, email });

      expect(await next()).toBe("/welcome/profile");
      await tx`update public.profiles set profile_completed_at = now() where id = ${id}`;
      expect(await next()).toBe("/welcome/introduction");
      await tx`update public.profiles set introduction_completed_at = now() where id = ${id}`;
      expect(await next()).toBe("/dashboard");
      expect(await resolvePostSignIn(tx, { id, email: null })).toBe("/sign-in?error=email");
    });
  });
});
