import { expect, test } from "vitest";

import type { Db } from "~/lib/db.server";
import { addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { ACTIVE_MEMBER, createTestContext, postTo } from "~/lib/test-services";
import { action as adminsAction } from "./admins";
import { action as applicationsAction } from "./applications";
import { loader as signInsLoader } from "./sign-ins";

describeDb("the admin pages, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  async function asAdmin(sql: Db, services: Parameters<typeof createTestContext>[0] = {}) {
    await sql`delete from public.user_roles where role_key = 'admin'`;
    const viewerId = await addMember(sql, "admin-pages@example.org", { displayName: "Ada" });
    await sql`insert into public.user_roles (profile_id, role_key) values (${viewerId}, 'admin')`;
    return { viewerId, ...createTestContext({ viewerId, sql, access: { ...ACTIVE_MEMBER, isAdmin: true }, ...services }) };
  }

  async function addApplication(sql: Db, email: string) {
    const profileId = await addMember(sql, email, { firstName: "Al", lastName: "Applicant", status: "pending" });
    const [application] = await sql<{ id: string }[]>`
      insert into public.applications (profile_id, introduction, location, country_code)
      values (${profileId}, 'Hello, I would like to join.', 'Seattle', 'US') returning id
    `;
    return application!.id;
  }

  test("approving an application welcomes the applicant by email, and declining one doesn't", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { context, sent } = await asAdmin(sql);
      const review = (applicationId: string, decision: string) =>
        postTo(applicationsAction, { applicationId, decision }, { context, url: "https://lumenetwork.org/admin/applications" });

      const approved = await addApplication(sql, "approved@example.org");
      expect(await review(approved, "approve")).toEqual({
        status: 200,
        data: { status: "Approved Al Applicant. We've emailed them to sign in." },
      });
      expect(sent).toMatchObject([{ to: "approved@example.org", stream: "outbound" }]);
      expect(sent[0]!.textBody).toContain("https://lumenetwork.org/sign-in");
      expect(await review(approved, "decline")).toMatchObject({ status: 409 });

      expect(await review(await addApplication(sql, "declined@example.org"), "decline")).toEqual({
        status: 200,
        data: { status: "Declined Al Applicant's application." },
      });
      expect(sent).toHaveLength(1);
      expect(await review(approved, "ponder")).toMatchObject({ status: 400 });
    });
  });

  test("says so when an approved applicant's email doesn't send, keeping the approval", async () => {
    await inRolledBackTransaction(async (sql) => {
      const failing = async () => ({ ok: false as const, status: 502, error: "down" });
      const { context } = await asAdmin(sql, { services: { sendEmail: failing } });
      const applicationId = await addApplication(sql, "unreached@example.org");
      const { data } = await postTo(applicationsAction, { applicationId, decision: "approve" }, { context });
      expect((data as { status: string }).status).toContain("the welcome email didn't send");
      expect(await sql`select status from public.applications where id = ${applicationId}`).toEqual([{ status: "approved" }]);
    });
  });

  test("grants Admin, and takes someone who steps down back to the dashboard", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { viewerId, context } = await asAdmin(sql);
      const bo = await addMember(sql, "bo-admin@example.org");
      const stepDown = { intent: "remove_admin", profileId: viewerId, reason: "Rotating off" };

      expect(await postTo(adminsAction, stepDown, { context })).toMatchObject({ status: 409 });
      expect(await postTo(adminsAction, { intent: "grant_admin", profileId: bo }, { context })).toMatchObject({ status: 200 });
      expect(await postTo(adminsAction, stepDown, { context })).toMatchObject({ location: "/dashboard" });
    });
  });

  test("shows sign-ins in the Admin's own time zone, or UTC", async () => {
    await inRolledBackTransaction(async (sql) => {
      const { viewerId, context } = await asAdmin(sql);
      await sql`
        insert into public.auth_events (kind, outcome, email, created_at)
        values ('link_requested', 'succeeded', 'zoned@example.org', '2027-01-01T00:30:00Z')
      `;
      const load = async (query = "?email=zoned@") => {
        const page = await signInsLoader({ context, request: new Request(`https://lumenetwork.org/admin/sign-ins${query}`) } as never);
        return { zone: page.zone, when: page.events.map((event) => event.when), page: page.page };
      };
      expect(await load()).toEqual({ zone: "UTC", when: ["Jan 1, 2027, 12:30:00 AM"], page: 1 });
      await sql`update public.profiles set time_zone = 'America/Toronto' where id = ${viewerId}`;
      expect(await load()).toMatchObject({ zone: "America/Toronto", when: ["Dec 31, 2026, 7:30:00 PM"] });
      expect(await load("?email=zoned@&page=-2")).toMatchObject({ page: 1 });
    });
  });
});
