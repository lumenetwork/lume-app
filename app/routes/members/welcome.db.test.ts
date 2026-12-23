import { expect, test } from "vitest";

import { claimArchive } from "~/lib/archive-claim.server";
import type { Db } from "~/lib/db.server";
import { getSignUpDraft } from "~/lib/sign-up-drafts.server";
import { addAuthUser, addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { ACTIVE_MEMBER, createTestContext, outcomeOf, postTo } from "~/lib/test-services";
import { action, loader } from "./welcome";

const profile = { firstName: "Rae", lastName: "Morgan", location: "Lisbon", countryCode: "PT", timeZone: "Europe/Lisbon" };
const email = "welcome-steps@example.org";

describeDb("the welcome steps, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  function steps(sql: Db, viewerId: string, nextWelcomePath = "/welcome/profile") {
    const { context } = createTestContext({ viewerId, email, sql, access: { ...ACTIVE_MEMBER, nextWelcomePath } });
    return {
      open: (step?: string) => outcomeOf(() => loader({ context, params: { step } } as never)),
      submit: (step: string, fields: Record<string, string>) => postTo(action, fields, { context, params: { step } }),
    };
  }

  test("a member fills in their profile, then their introduction, and is done", async () => {
    await inRolledBackTransaction(async (sql) => {
      const id = await addMember(sql, email);
      const { submit } = steps(sql, id);

      expect(await submit("profile", { ...profile, firstName: " " })).toMatchObject({
        status: 400,
        data: { errors: { firstName: "Enter your first name." }, fields: { location: "Lisbon" } },
      });
      expect(await submit("profile", profile)).toMatchObject({ location: "/welcome/introduction" });
      expect(await submit("introduction", { shortBio: "", introduction: "Short" })).toMatchObject({
        status: 400,
        data: { introduction: "Short" },
      });
      expect(await submit("introduction", { shortBio: "", introduction: "Glad to be here with you." })).toMatchObject({
        location: "/dashboard",
      });
      expect(
        await sql`
          select display_name, short_bio, introduction, profile_completed_at is not null as profile_done,
                 introduction_completed_at is not null and onboarding_completed_at is not null as all_done
          from public.profiles where id = ${id}
        `,
      ).toEqual([
        { display_name: "Rae Morgan", short_bio: null, introduction: "Glad to be here with you.", profile_done: true, all_done: true },
      ]);
    });
  });

  test("a returning member's steps open filled in, and ask about their old organization", async () => {
    await inRolledBackTransaction(async (sql) => {
      const id = await addAuthUser(sql, email);
      await sql`
        insert into public.user_archive (legacy_id, email, display_name, location, organization)
        values ('welcome-steps', ${email}, 'Rae Morgan', 'Lisbon', 'Steps Institute')
      `;
      await claimArchive(sql, { userId: id, email }, async () => {});
      await sql`
        insert into public.application_drafts (email, first_name, last_name, location, country_code, introduction)
        values (${email}, 'Rae', 'Morgan', 'Porto', 'PT', 'Written on the Join page.')
      `;
      const { open, submit } = steps(sql, id);

      expect(await open("profile")).toMatchObject({
        returning: true,
        fromSignUp: true,
        orgSuggestion: "Steps Institute",
        // The Join page's answers are newer than the archive's.
        profile: { firstName: "Rae", location: "Porto", introduction: "Written on the Join page." },
      });
      expect(await submit("profile", profile)).toMatchObject({ status: 400, data: { orgError: expect.any(String) } });
      expect(await submit("profile", { ...profile, archiveOrganization: "add" })).toMatchObject({ status: 302 });
      expect(await sql`select 1 from public.profile_organizations where profile_id = ${id}`).toHaveLength(1);

      // Back on a finished step, they see what they saved, not what the Join page had.
      expect(await steps(sql, id, "/welcome/introduction").open("profile")).toMatchObject({ profile: { location: "Lisbon" } });
      expect(await steps(sql, id, "/welcome/introduction").open("introduction")).toMatchObject({
        profile: { introduction: "Written on the Join page." },
      });

      await submit("introduction", { introduction: "Glad to be back with you." });
      expect(await getSignUpDraft(sql, email)).toBeNull();
    });
  });

  test("addresses that aren't a step lead on, or are 404s", async () => {
    await inRolledBackTransaction(async (sql) => {
      const id = await addMember(sql, email);
      const location = (outcome: unknown) => (outcome as Response).headers.get("Location");
      const { open } = steps(sql, id);
      expect(location(await open())).toBe("/welcome/profile");
      expect(location(await open("agreements"))).toBe("/welcome/profile");
      expect(await open("payment")).toMatchObject({ status: 404 });
      expect(location(await steps(sql, id, "/dashboard").open("profile"))).toBe("/dashboard");
    });
  });
});
