import { describe, expect, test } from "vitest";

import type { Db } from "./db.server";
import { listRecentArrivals } from "./recent-arrivals.server";
import { connectTestDb, testDbReachable } from "./test-db";

const describeDb = (await testDbReachable()) ? describe : describe.skip;

describeDb("the dashboard's recent arrivals against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  /** `arrivesIn` is minutes from now, so these members sort ahead of any the database holds. */
  async function member(tx: Db, name: string, arrivesIn: number | null, status = "active") {
    const email = `arrival-${name.toLowerCase()}@example.org`;
    const [user] = await tx<{ id: string }[]>`
      insert into auth.users (id, email, aud, role)
      values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated')
      returning id
    `;
    await tx`
      insert into public.profiles (id, email, display_name, status, onboarding_completed_at)
      values (${user!.id}, ${email}, ${name}, ${status}, now() + ${arrivesIn}::int * interval '1 minute')
    `;
    return user!.id;
  }

  test("lists the newest first and leaves out those who shouldn't show", async () => {
    await inRolledBackTransaction(async (tx) => {
      await member(tx, "Earlier", 1);
      await member(tx, "Latest", 2);
      const hidden = await member(tx, "Hidden", 3);
      await tx`insert into public.member_preferences (profile_id, show_in_directory) values (${hidden}, false)`;
      await member(tx, "Deactivated", 4, "deactivated");
      await member(tx, "Unfinished", null);

      const arrivals = await listRecentArrivals(tx, "UTC", 2);
      expect(arrivals.map((a) => a.displayName)).toEqual(["Latest", "Earlier"]);
    });
  });
});
