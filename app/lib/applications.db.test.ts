import { expect, test } from "vitest";

import {
  getAdminCounts,
  getOwnApplicationStatus,
  listPendingApplications,
  reviewApplication,
} from "./applications.server";
import type { Db } from "./db.server";
import { resolvePostSignIn } from "./post-sign-in.server";
import { saveSignUpDraft } from "./sign-up-drafts.server";
import { addAuthUser, addMember, connectTestDb, describeDb } from "./test-db";

describeDb("reviewing applications against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  async function seed(tx: Db) {
    const reviewerId = await addMember(tx, "reviewer@example.org", { displayName: "Reviewer" });
    const applicantId = await addMember(tx, "applicant@example.org", {
      firstName: "Applicant",
      lastName: "Person",
      status: "pending",
    });
    const [app] = await tx<{ id: string }[]>`
      insert into public.applications (profile_id, introduction, location, country_code)
      values (${applicantId}, 'Hello there, I would like to join.', 'Seattle', 'US')
      returning id
    `;
    return { reviewerId, applicantId, applicationId: app!.id };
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
      const userId = await addAuthUser(tx, email);
      await tx`
        insert into public.user_archive (legacy_id, email, display_name, legacy_joined_at)
        values ('counts-test', ${email}, 'Rae Morgan', '2015-03-01')
      `;
      await resolvePostSignIn(tx, { id: userId, email });

      const claimed = await getAdminCounts(tx);
      expect(claimed.activeMembers).toBe(before.activeMembers + 1);
      expect(claimed.activatedLast30Days).toBe(before.activatedLast30Days + 1);

      await tx`
        update public.membership_periods
        set starts_at = now() - interval '1 year', ends_at = now()
        where profile_id = ${userId}
      `;
      await tx`
        insert into public.membership_periods (profile_id, ends_at, kind)
        values (${userId}, now() + interval '1 year', 'annual_contribution')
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
      const userId = await addAuthUser(tx, email);
      await tx`
        insert into public.application_drafts (email, first_name, last_name, location, country_code, introduction)
        values (${email}, 'Dana', 'Draft', 'Oslo', 'NO', 'Practising developmental coaching.')
      `;
      const notified: string[] = [];

      const next = await resolvePostSignIn(tx, { id: userId, email }, {
        notifyAdminOnApplication: async (name) => void notified.push(name),
      });

      expect(next).toBe("/pending");
      expect(notified).toEqual(["Dana Draft"]);
      expect(await getOwnApplicationStatus(tx, userId)).toBe("pending");
      expect(await tx`select 1 from public.application_drafts where email = ${email}`).toHaveLength(0);
    });
  });

  test("a draft left over a week isn't an application", async () => {
    await inRolledBackTransaction(async (tx) => {
      const email = "applied-late@example.org";
      const userId = await addAuthUser(tx, email);
      await saveSignUpDraft(tx, {
        email, firstName: "Lou", lastName: "Late", location: "Oslo", countryCode: "NO", introduction: "Hello.", referralNote: null,
      });
      await tx`update public.application_drafts set expires_at = now() - interval '1 minute' where email = ${email}`;
      expect(await resolvePostSignIn(tx, { id: userId, email })).toBe("/unrecognized-email");
    });
  });

  test("applying again updates an application still waiting, without telling the Admins twice", async () => {
    await inRolledBackTransaction(async (tx) => {
      const email = "applies-twice@example.org";
      const userId = await addAuthUser(tx, email);
      const notified: string[] = [];
      const apply = async (introduction: string, referralNote: string | null) => {
        await saveSignUpDraft(tx, { email, firstName: "Tess", lastName: "Twice", location: "Oslo", countryCode: "NO", introduction, referralNote });
        const options = { notifyAdminOnApplication: async (name: string) => void notified.push(name) };
        expect(await resolvePostSignIn(tx, { id: userId, email }, options)).toBe("/pending");
      };
      const application = async () =>
        (await tx`select introduction, referral_note as "referralNote", status from public.applications where profile_id = ${userId}`)[0];

      await apply("My first try.", null);
      await apply("A better introduction.", "Ada told me");
      expect(await application()).toEqual({ introduction: "A better introduction.", referralNote: "Ada told me", status: "pending" });

      expect(notified).toEqual(["Tess Twice"]);

      // Once it's reviewed, what it said stands, but the Admins hear that they've tried again.
      await tx`update public.applications set status = 'declined' where profile_id = ${userId}`;
      await apply("Once more.", null);
      expect(await application()).toEqual({ introduction: "A better introduction.", referralNote: "Ada told me", status: "declined" });
      expect(notified).toEqual(["Tess Twice", "Tess Twice"]);
    });
  });
});
