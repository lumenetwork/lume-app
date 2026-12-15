import postgres from "postgres";
import { afterAll, describe, expect, test } from "vitest";

import { canReachLocalDb, LOCAL_DATABASE_URL } from "../local";

const dbUrl = process.env.DATABASE_URL ?? LOCAL_DATABASE_URL;
const requireDb = Boolean(process.env.CI || process.env.REQUIRE_DB);
const reachable = requireDb ? true : await canReachLocalDb(dbUrl);
const describeDb = reachable ? describe : describe.skip;

describeDb("row-level security backstop", () => {
  const sql = postgres(dbUrl, { max: 1, fetch_types: false, onnotice: () => {} });

  afterAll(() => sql.end());

  async function inRolledBackTransaction(work: (tx: postgres.TransactionSql) => Promise<void>) {
    const rollback = new Error("rollback");
    await expect(
      sql.begin(async (tx) => {
        await work(tx);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  }

  test("every public table has RLS enabled and no policies", async () => {
    const tables = await sql<{ tablename: string; rowsecurity: boolean }[]>`
      select tablename, rowsecurity from pg_tables where schemaname = 'public'
    `;
    expect(tables.length).toBeGreaterThan(0);
    expect(tables.filter((t) => !t.rowsecurity).map((t) => t.tablename)).toEqual([]);

    const policies = await sql`
      select tablename, policyname from pg_policies where schemaname = 'public'
    `;
    expect(policies).toEqual([]);
  });

  test("ensure_rls automatically enables RLS on newly created public tables", async () => {
    await inRolledBackTransaction(async (tx) => {
      await tx.unsafe(
        `create table public._rls_trigger_probe (id uuid primary key default gen_random_uuid())`,
      );
      const [row] = await tx<{ rowsecurity: boolean }[]>`
        select rowsecurity from pg_tables where schemaname = 'public' and tablename = '_rls_trigger_probe'
      `;
      expect(row?.rowsecurity).toBe(true);
    });
  });

  test("the Data API's roles read no rows from any public table", async () => {
    await inRolledBackTransaction(async (tx) => {
      const [user] = await tx<{ id: string }[]>`
        insert into auth.users (id, email, aud, role)
        values (gen_random_uuid(), 'rls-test@example.org', 'authenticated', 'authenticated')
        returning id
      `;
      const [other] = await tx<{ id: string }[]>`
        insert into auth.users (id, email, aud, role)
        values (gen_random_uuid(), 'rls-other@example.org', 'authenticated', 'authenticated')
        returning id
      `;

      await tx`
        insert into public.profiles (id, email, first_name, last_name, display_name, status)
        values
          (${user!.id}, 'rls-test@example.org', 'Ada', 'Lovelace', 'Ada Lovelace', 'active'),
          (${other!.id}, 'rls-other@example.org', 'Grace', 'Hopper', 'Grace Hopper', 'pending')
      `;
      await tx`
        insert into public.user_archive (legacy_source, legacy_id, email, display_name)
        values ('lume_sql', 'legacy-1', 'archive@example.org', 'Archived Member')
      `;
      await tx`insert into public.member_preferences (profile_id) values (${user!.id})`;
      await tx`
        insert into public.roles (key, name, built_in)
        values ('probe_role', 'Probe Role', false)
        on conflict (key) do nothing
      `;
      await tx`
        insert into public.user_roles (profile_id, role_key, granted_by)
        values (${user!.id}, 'admin', ${user!.id})
      `;
      await tx`
        insert into public.role_audit_log (profile_id, role_key, role_name, action, actor_id, reason)
        values (${user!.id}, 'admin', 'Admin', 'granted', ${user!.id}, 'Initial seed')
      `;
      await tx`
        insert into public.application_drafts (email, first_name, last_name, location, country_code, introduction, agreements_accepted_at)
        values ('draft@example.org', 'Alan', 'Turing', 'London', 'GB', 'Interested in adult development.', now())
      `;
      await tx`
        insert into public.applications (profile_id, introduction, location, country_code, status)
        values (${other!.id}, 'Curious practitioner.', 'Boston', 'US', 'pending')
      `;
      const [invite] = await tx<{ id: string }[]>`
        insert into public.invites (code, created_by, note, inviter_strength, expires_at)
        values ('ABCDEFGH23', ${user!.id}, 'Join us!', 3, now() + interval '7 days')
        returning id
      `;
      await tx`
        insert into public.invite_hints (invite_id, suggested_profile_id)
        values (${invite!.id}, ${user!.id})
      `;
      await tx`
        insert into public.membership_periods (profile_id, ends_at, kind)
        values (${user!.id}, now() + interval '1 year', 'complimentary_relaunch')
      `;
      await tx`
        insert into public.media_objects (r2_key, uploader_id, scope, filename, mime_type, byte_size)
        values ('00000000-0000-4000-8000-000000000001.png', ${user!.id}, 'public', 'probe.png', 'image/png', 128)
      `;
      await tx`
        insert into public.email_suppressions (email, stream, reason, origin)
        values ('suppressed@example.org', 'broadcasts', 'ManualSuppression', 'Recipient')
      `;
      await tx`
        insert into public.contact_submissions (first_name, last_name, email, message)
        values ('Ada', 'Lovelace', 'ada@example.org', 'Hello from the test suite.')
      `;

      const tables = await tx<{ tablename: string }[]>`
        select tablename from pg_tables where schemaname = 'public'
      `;
      for (const { tablename } of tables) {
        const seeded = await tx.unsafe(`select 1 from public.${tablename} limit 1`);
        expect(seeded, `seed a row in ${tablename} above`).toHaveLength(1);
      }

      for (const role of ["anon", "authenticated"]) {
        for (const { tablename } of tables) {
          const rows = await tx
            .savepoint(async (sp) => {
              await sp.unsafe(`set local role ${role}`);
              return sp.unsafe(`select 1 from public.${tablename}`);
            })
            .catch(() => []);
          await tx.unsafe("reset role");
          expect(rows, `${role} reading ${tablename}`).toHaveLength(0);
        }
      }
    });
  });
});
