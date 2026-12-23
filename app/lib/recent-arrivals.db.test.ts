import { expect, test } from "vitest";

import { reviewApplication } from "./applications.server";
import type { Db } from "./db.server";
import { listRecentArrivals } from "./recent-arrivals.server";
import { saveSignUpDraft, submitSignUpDraft } from "./sign-up-drafts.server";
import { addAuthUser, addMember, connectTestDb, describeDb } from "./test-db";

describeDb("the dashboard's recent arrivals against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  /** `arrivesIn` is minutes from now, so these members sort ahead of any the database holds. */
  async function arrival(tx: Db, name: string, arrivesIn: number | null, status: "active" | "deactivated" = "active") {
    const id = await addMember(tx, `arrival-${name.toLowerCase()}@example.org`, { displayName: name, status });
    await tx`
      update public.profiles
      set profile_completed_at = now(),
          introduction_completed_at = now() + ${arrivesIn}::int * interval '1 minute',
          onboarding_completed_at = now() + ${arrivesIn}::int * interval '1 minute'
      where id = ${id}
    `;
    return id;
  }

  test("lists the newest first and leaves out those who shouldn't show", async () => {
    await inRolledBackTransaction(async (tx) => {
      await arrival(tx, "Earlier", 1);
      await arrival(tx, "Latest", 2);
      const hidden = await arrival(tx, "Hidden", 3);
      await tx`insert into public.member_preferences (profile_id, show_in_directory) values (${hidden}, false)`;
      await arrival(tx, "Deactivated", 4, "deactivated");
      await arrival(tx, "Unfinished", null);

      const arrivals = await listRecentArrivals(tx, "UTC", 2);
      expect(arrivals.map((a) => a.displayName)).toEqual(["Latest", "Earlier"]);
    });
  });

  test("lists an applicant from the day they're approved, since their application did the welcome steps", async () => {
    await inRolledBackTransaction(async (tx) => {
      const email = "arrival-applicant@example.org";
      const viewer = { userId: await addAuthUser(tx, email), email };
      await saveSignUpDraft(tx, {
        email, firstName: "Ari", lastName: "Approved", location: "Oslo", countryCode: "NO", introduction: "Hello.", referralNote: null,
      });
      await submitSignUpDraft(tx, viewer);
      await tx`update public.profiles set profile_completed_at = now() - interval '9 days', introduction_completed_at = now() - interval '9 days' where id = ${viewer.userId}`;
      const ari = async () => (await listRecentArrivals(tx, "UTC", 100)).find((a) => a.id === viewer.userId);
      expect(await ari()).toBeUndefined();

      const [application] = await tx<{ id: string }[]>`select id from public.applications where profile_id = ${viewer.userId}`;
      const reviewerId = await addMember(tx, "arrival-reviewer@example.org");
      await reviewApplication(tx, { applicationId: application!.id, decision: "approved", note: null, reviewerId });
      expect(await ari()).toMatchObject({ displayName: "Ari Approved", arrived: "Today" });
    });
  });
});
