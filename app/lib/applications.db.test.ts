import { describe, expect, test } from "vitest";

import {
  getAdminCounts,
  getOwnApplicationStatus,
  listPendingApplications,
  reviewApplication,
} from "./applications.server";
import { resolvePostSignIn } from "./auth.server";
import type { Db } from "./db.server";
import { connectTestDb, testDbReachable } from "./test-db";

const describeDb = (await testDbReachable()) ? describe : describe.skip;

describeDb("reviewing applications against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  async function seed(tx: Db) {
    const [reviewer] = await tx<{ id: string }[]>`
      insert into auth.users (id, email, aud, role)
      values (gen_random_uuid(), 'reviewer@example.org', 'authenticated', 'authenticated')
      returning id
    `;
    const [applicant] = await tx<{ id: string }[]>`
      insert into auth.users (id, email, aud, role)
      values (gen_random_uuid(), 'applicant@example.org', 'authenticated', 'authenticated')
      returning id
    `;
    await tx`
      insert into public.profiles (id, email, display_name, status)
      values (${reviewer!.id}, 'reviewer@example.org', 'Reviewer', 'active'),
             (${applicant!.id}, 'applicant@example.org', 'Applicant Person', 'pending')
    `;
    await tx`update public.profiles set first_name = 'Applicant' where id = ${applicant!.id}`;
    const [app] = await tx<{ id: string }[]>`
      insert into public.applications (profile_id, introduction, location, country_code)
      values (${applicant!.id}, 'Hello there, I would like to join.', 'Seattle', 'US')
      returning id
    `;
    return { reviewerId: reviewer!.id, applicantId: applicant!.id, applicationId: app!.id };
  }

  test("approving activates the applicant with preferences and a complimentary year", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { reviewerId, applicantId, applicationId } = await seed(tx);
      expect((await listPendingApplications(tx)).map((a) => a.id)).toContain(applicationId);

      const result = await reviewApplication(tx, { applicationId, decision: "approved", note: "Known to Ada", reviewerId });
      expect(result).toEqual({
        ok: true,
        decision: "approved",
        applicant: { email: "applicant@example.org", firstName: "Applicant", displayName: "Applicant Person" },
      });

      const [profile] = await tx`
        select status, activation_source, joined_at is not null as joined from public.profiles where id = ${applicantId}
      `;
      expect(profile).toEqual({ status: "active", activation_source: "admin_approved", joined: true });
      const [app] = await tx`select status, reviewed_by, review_note from public.applications where id = ${applicationId}`;
      expect(app).toEqual({ status: "approved", reviewed_by: reviewerId, review_note: "Known to Ada" });
      const prefs = await tx`select 1 from public.member_preferences where profile_id = ${applicantId}`;
      expect(prefs).toHaveLength(1);
      const periods = await tx`select kind from public.membership_periods where profile_id = ${applicantId}`;
      expect(periods).toEqual([{ kind: "complimentary_relaunch" }]);
      expect((await listPendingApplications(tx)).map((a) => a.id)).not.toContain(applicationId);
    });
  });

  test("declining keeps the applicant pending and tells them on /pending", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { reviewerId, applicantId, applicationId } = await seed(tx);
      await reviewApplication(tx, { applicationId, decision: "declined", note: null, reviewerId });

      const [profile] = await tx`select status from public.profiles where id = ${applicantId}`;
      expect(profile).toEqual({ status: "pending" });
      expect(await getOwnApplicationStatus(tx, applicantId)).toBe("declined");
      const periods = await tx`select 1 from public.membership_periods where profile_id = ${applicantId}`;
      expect(periods).toHaveLength(0);
    });
  });

  test("an application can be reviewed only once", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { reviewerId, applicationId } = await seed(tx);
      await reviewApplication(tx, { applicationId, decision: "approved", note: null, reviewerId });
      const again = await reviewApplication(tx, { applicationId, decision: "declined", note: null, reviewerId });
      expect(again).toEqual({ ok: false, problem: "Applicant Person's application was already approved." });
    });
  });

  test("a deactivated account can't be approved", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { reviewerId, applicantId, applicationId } = await seed(tx);
      await tx`update public.profiles set status = 'deactivated' where id = ${applicantId}`;
      const result = await reviewApplication(tx, { applicationId, decision: "approved", note: null, reviewerId });
      expect(result).toMatchObject({ ok: false });
      const [app] = await tx`select status from public.applications where id = ${applicationId}`;
      expect(app).toEqual({ status: "pending" });
    });
  });
});

describeDb("the admin dashboard's counts against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("a returning member counts as activated when they claim, and a renewal doesn't count again", async () => {
    await inRolledBackTransaction(async (tx) => {
      // The local database may hold other members, so compare with the counts before.
      const before = await getAdminCounts(tx);
      const email = "counts-claimer@example.org";
      const [user] = await tx<{ id: string }[]>`
        insert into auth.users (id, email, aud, role)
        values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated')
        returning id
      `;
      await tx`
        insert into public.user_archive (legacy_id, email, display_name, legacy_joined_at)
        values ('counts-test', ${email}, 'Rae Morgan', '2015-03-01')
      `;
      await resolvePostSignIn(tx, { id: user!.id, email });

      const claimed = await getAdminCounts(tx);
      expect(claimed.activeMembers).toBe(before.activeMembers + 1);
      expect(claimed.activatedLast30Days).toBe(before.activatedLast30Days + 1);

      await tx`
        update public.membership_periods
        set starts_at = now() - interval '1 year', ends_at = now()
        where profile_id = ${user!.id}
      `;
      await tx`
        insert into public.membership_periods (profile_id, ends_at, kind)
        values (${user!.id}, now() + interval '1 year', 'annual_contribution')
      `;
      const renewed = await getAdminCounts(tx);
      expect(renewed.activeMembers).toBe(before.activeMembers + 1);
      expect(renewed.activatedLast30Days).toBe(before.activatedLast30Days);
    });
  });
});

describeDb("submitting an application against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("verifying the email turns a sign-up draft into a pending application", async () => {
    await inRolledBackTransaction(async (tx) => {
      const email = "applicant-draft@example.org";
      const [user] = await tx<{ id: string }[]>`
        insert into auth.users (id, email, aud, role)
        values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated')
        returning id
      `;
      await tx`
        insert into public.application_drafts (email, first_name, last_name, location, country_code, introduction)
        values (${email}, 'Dana', 'Draft', 'Oslo', 'NO', 'Practising developmental coaching.')
      `;
      const notified: string[] = [];

      const next = await resolvePostSignIn(tx, { id: user!.id, email }, {
        notifyAdminOnApplication: async (name) => void notified.push(name),
      });

      expect(next).toBe("/pending");
      expect(notified).toEqual(["Dana Draft"]);
      expect(await getOwnApplicationStatus(tx, user!.id)).toBe("pending");
      expect(await tx`select 1 from public.application_drafts where email = ${email}`).toHaveLength(0);
    });
  });
});
