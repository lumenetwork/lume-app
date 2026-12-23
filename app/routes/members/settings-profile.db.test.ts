import { expect, test } from "vitest";

import { addMember, connectTestDb, describeDb } from "~/lib/test-db";
import { ACTIVE_MEMBER, createTestContext, postTo } from "~/lib/test-services";
import { action, loader } from "./settings-profile";

const profile = {
  firstName: "Ada",
  lastName: "Lovelace",
  location: "London",
  countryCode: "GB",
  timeZone: "Europe/London",
  introduction: "Numbers and poetry.",
};

describeDb("the profile settings page, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("saves the profile, or says what's wrong and saves nothing", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "profile-page@example.org");
      const { context } = createTestContext({ viewerId, sql });
      const load = async () =>
        (await loader({ context, request: new Request("https://lumenetwork.org/settings/profile") } as never)).profile;

      expect(await postTo(action, { ...profile, intent: "save_profile" }, { context })).toEqual({
        status: 200,
        data: { profileSaved: true },
      });
      expect(await load()).toMatchObject(profile);

      const refused = await postTo(action, { ...profile, intent: "save_profile", firstName: " ", location: "Paris" }, { context });
      expect(refused).toMatchObject({ status: 400, data: { profileErrors: { firstName: "Enter your first name." } } });
      expect(await load()).toMatchObject(profile);
    });
  });

  test("refuses an intent it doesn't know, rather than saving a profile", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "profile-page@example.org", { displayName: "Before" });
      const { context } = createTestContext({ viewerId, sql });
      const answer = await postTo(action, { ...profile, intent: "save_pronouns" }, { context });
      expect(answer).toEqual({ status: 400, data: { error: "Unknown action." } });
      expect(await sql`select display_name from public.profiles where id = ${viewerId}`).toEqual([{ display_name: "Before" }]);
    });
  });

  test("only an Admin's survey changes are taken", async () => {
    await inRolledBackTransaction(async (sql) => {
      const viewerId = await addMember(sql, "profile-page@example.org");
      const add = { intent: "admin_survey", surveyAction: "add_question", label: "New one?", kind: "short_text" };
      const as = (isAdmin: boolean) =>
        postTo(action, add, createTestContext({ viewerId, sql, access: { ...ACTIVE_MEMBER, isAdmin } }));
      expect(await as(false)).toMatchObject({ status: 403 });
      expect(await as(true)).toMatchObject({ status: 200, data: { adminSurveyStatus: 'Added survey question "New one?".' } });
    });
  });
});
