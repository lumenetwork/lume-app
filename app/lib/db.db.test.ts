import { expect, test } from "vitest";

import { asActor, type Db } from "./db.server";
import { connectTestDb, describeDb } from "./test-db";

describeDb("a query's timestamps", () => {
  const { sql } = connectTestDb();

  test("come back as Dates", async () => {
    const [row] = await sql<{ at: Date; none: Date | null }[]>`
      select timestamptz '2027-03-14 12:00:00Z' as at, null::timestamptz as none
    `;
    expect(row).toEqual({ at: new Date("2027-03-14T12:00:00Z"), none: null });
  });
});

describeDb("asActor against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();
  const ACTOR = "11111111-1111-4111-8111-111111111111";

  const insert = (sql: Db, message: string) => sql`
    insert into public.contact_submissions (first_name, last_name, email, message)
    values ('As', 'Actor', 'as-actor@example.org', ${message})
  `;
  const messages = async (sql: Db) => {
    const rows = await sql<{ message: string }[]>`
      select message from public.contact_submissions where email = 'as-actor@example.org' order by message
    `;
    return rows.map((r) => r.message);
  };

  test("names the actor, and keeps what a successful response wrote, nested transactions included", async () => {
    await inRolledBackTransaction(async (tx) => {
      const response = await asActor(tx, ACTOR, async (sql) => {
        expect(await sql`select current_setting('app.actor') as actor`).toEqual([{ actor: ACTOR }]);
        await insert(sql, "outer");
        await sql.begin(async (inner) => void (await insert(inner, "inner")));
        return new Response("saved");
      });
      expect(await response.text()).toBe("saved");
      expect(await messages(tx)).toEqual(["inner", "outer"]);
    });
  });

  test("a server error response, or a thrown error, saves nothing", async () => {
    await inRolledBackTransaction(async (tx) => {
      const response = await asActor(tx, ACTOR, async (sql) => {
        await insert(sql, "lost");
        return new Response("broken", { status: 500 });
      });
      expect(response.status).toBe(500);
      expect(await messages(tx)).toEqual([]);

      const thrown = new Error("boom");
      await expect(
        asActor(tx, ACTOR, async (sql) => {
          await insert(sql, "lost too");
          throw thrown;
        }),
      ).rejects.toBe(thrown);
      expect(await messages(tx)).toEqual([]);
    });
  });

  test("a client error response keeps what was written, such as the record of a failed attempt", async () => {
    await inRolledBackTransaction(async (tx) => {
      await asActor(tx, ACTOR, async (sql) => {
        await insert(sql, "kept");
        return new Response("no", { status: 400 });
      });
      expect(await messages(tx)).toEqual(["kept"]);
    });
  });
});
