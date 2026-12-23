import { expect, test } from "vitest";

import type { Db } from "./db.server";
import { listRecentArrivals } from "./recent-arrivals.server";
import { addMember, connectTestDb, describeDb } from "./test-db";

describeDb("the dashboard's recent arrivals against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  /** `arrivesIn` is minutes from now, so these members sort ahead of any the database holds. */
  async function arrival(tx: Db, name: string, arrivesIn: number | null, status: "active" | "deactivated" = "active") {
    const id = await addMember(tx, `arrival-${name.toLowerCase()}@example.org`, { displayName: name, status });
    await tx`
      update public.profiles set onboarding_completed_at = now() + ${arrivesIn}::int * interval '1 minute' where id = ${id}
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
});
