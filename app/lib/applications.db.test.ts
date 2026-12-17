import { describe, expect, test } from "vitest";

import { getOwnApplicationStatus, listPendingApplications, reviewApplication } from "./applications.server";
import type { Db } from "./db.server";
import { connectTestDb, testDbReachable } from "./test-db";

const describeDb = (await testDbReachable()) ? describe : describe.skip;

describeDb("reviewing applications against Postgres", () => {
  const { inRolledBackTransaction: inTransaction } = connectTestDb();
  // reviewApplication opens its own transaction; inside the rolled-back one its `begin` becomes a
  // savepoint, as it does inside the app's per-request transaction (`asActor`).
  const inRolledBackTransaction = (work: (tx: Db) => Promise<void>) =>
    inTransaction((tx) => {
      const t = tx as unknown as { savepoint: (cb: unknown) => unknown };
      const savepoint = (...args: unknown[]) => t.savepoint(args.at(-1));
      return work(new Proxy(tx, { get: (target, key) => (key === "begin" ? savepoint : Reflect.get(target, key)) }));
    });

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

      const [profile] = await tx`select status, activation_source from public.profiles where id = ${applicantId}`;
      expect(profile).toEqual({ status: "active", activation_source: "admin_approved" });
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
