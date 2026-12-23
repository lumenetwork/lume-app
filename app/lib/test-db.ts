/// <reference types="node" />
// Vitest runs this in Node, which the app's own tsconfig doesn't include.
import postgres from "postgres";
import { afterAll, describe, expect } from "vitest";

import type { Db } from "./db.server";

/**
 * Whether database tests can run: always in CI and `npm run test:db`, which then fail loudly if
 * Postgres is down, otherwise only when local Postgres answers, so offline `npm test` skips them.
 */
async function testDbReachable(): Promise<boolean> {
  if (process.env.CI || process.env.REQUIRE_DB) return true;
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  const probe = postgres(url, { max: 1, fetch_types: false, connect_timeout: 1, onnotice: () => {} });
  try {
    await probe`select 1`;
    return true;
  } catch {
    return false;
  } finally {
    await probe.end({ timeout: 0 });
  }
}

/** `describe` for tests that need Postgres, skipped when it can't be reached. */
export const describeDb: typeof describe.skip = (await testDbReachable()) ? describe : describe.skip;

/**
 * Connects a test file to the local database, with the app's own client options, and closes the
 * connection after the file's tests. `vitest.config.ts` sets `DATABASE_URL`.
 */
export function connectTestDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is unset; run database tests through Vitest");
  const sql = postgres(url, { max: 1, fetch_types: false, onnotice: () => {} });
  afterAll(() => sql.end());

  /**
   * Runs `work` in a transaction that always rolls back, so tests leave no rows behind. Code under
   * test that opens its own transaction gets a savepoint, as inside the app's per-request
   * transaction (`asActor`).
   */
  async function inRolledBackTransaction(work: (tx: Db) => Promise<void>) {
    const rollback = new Error("rollback");
    await expect(
      sql.begin(async (tx) => {
        const savepoint = (...args: unknown[]) => tx.savepoint(args.at(-1) as (sql: typeof tx) => unknown);
        const db = new Proxy(tx, { get: (target, key) => (key === "begin" ? savepoint : Reflect.get(target, key)) });
        await work(db as unknown as Db);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  }

  return { sql, inRolledBackTransaction };
}

/** Adds a Supabase Auth account, which every profile belongs to, and returns its ID. */
export async function addAuthUser(sql: Db, email: string): Promise<string> {
  const [user] = await sql<{ id: string }[]>`
    insert into auth.users (id, email, aud, role)
    values (gen_random_uuid(), ${email}, 'authenticated', 'authenticated')
    returning id
  `;
  return user!.id;
}

/** Adds an account with a profile, an active member's unless `status` says otherwise, and returns its ID. */
export async function addMember(
  sql: Db,
  email: string,
  { firstName = "Test", lastName = "Member", displayName = `${firstName} ${lastName}`, status = "active" }: {
    firstName?: string;
    lastName?: string;
    displayName?: string;
    status?: "active" | "pending" | "deactivated";
  } = {},
): Promise<string> {
  const id = await addAuthUser(sql, email);
  await sql`
    insert into public.profiles (id, email, first_name, last_name, display_name, status)
    values (${id}, ${email}, ${firstName}, ${lastName}, ${displayName}, ${status})
  `;
  return id;
}
