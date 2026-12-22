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
      const [archive] = await tx<{ id: string }[]>`
        insert into public.user_archive (legacy_source, legacy_id, email, display_name)
        values ('lume_sql', 'legacy-1', 'archive@example.org', 'Archived Member')
        returning id
      `;
      await tx`
        insert into public.connections (source_profile_id, target_archive_id, strength, reason, origin, legacy_source, legacy_id)
        values (${user!.id}, ${archive!.id}, 3, 'Co-hosted Salon', 'sumapp', 'sumapp', 'edge-1')
      `;
      const [legacyCategory] = await tx<{ id: string }[]>`
        insert into public.legacy_forum_categories (legacy_source, legacy_id, slug, name, is_introductions)
        values ('lume_sql', 'cat-1', 'member-introductions', 'Member Introductions', true)
        returning id
      `;
      const [legacyThread] = await tx<{ id: string }[]>`
        insert into public.legacy_forum_threads (legacy_source, legacy_id, category_id, title, slug, author_archive_id)
        values ('lume_sql', 'thread-1', ${legacyCategory!.id}, 'Hello from 2023', 'hello-from-2023', ${archive!.id})
        returning id
      `;
      await tx`
        insert into public.legacy_forum_posts (legacy_source, legacy_id, thread_id, author_archive_id, body_markdown)
        values ('lume_sql', 'post-1', ${legacyThread!.id}, ${archive!.id}, 'Excited to be part of Lume.')
      `;
      await tx`
        insert into public.legacy_events (legacy_source, legacy_id, title, host_archive_id, starts_at)
        values ('lume_sql', 'event-1', 'Winter Inquiry Salon', ${archive!.id}, now() - interval '90 days')
      `;
      await tx`
        insert into public.legacy_resources (legacy_source, legacy_id, title, kind, external_url, author_archive_id)
        values ('lume_sql', 'res-1', 'Polarity Mapping Guide', 'link', 'https://lumenetwork.org/about', ${archive!.id})
      `;
      await tx`
        insert into public.archived_gathering_registrations (legacy_entry_id, gathering_year, gathering, archive_id, first_name, registered_at)
        values ('entry-1', 2019, 'Gathering 2019', ${archive!.id}, 'Archived', now() - interval '7 years')
      `;
      await tx`
        insert into public.legacy_survey_attributes (archive_id, legacy_source, question_key, question_label, answer_values)
        values (${archive!.id}, 'sumapp', 'practices', 'Practices', array['Immunity to Change']::text[])
      `;
      await tx`
        insert into public.private_member_addresses (profile_id, address_line1, city, state_region, postal_code, country_code)
        values (${user!.id}, '100 Commons Way', 'Boston', 'MA', '02110', 'US')
      `;
      const [org] = await tx<{ id: string }[]>`
        insert into public.organizations (slug, name, website_url, description, created_by)
        values ('probe-institute', 'Probe Institute', 'https://lumenetwork.org', 'Probe org', ${user!.id})
        returning id
      `;
      await tx`
        insert into public.profile_organizations (profile_id, organization_id, role_title)
        values (${user!.id}, ${org!.id}, 'Fellow')
      `;
      const [surveyQuestion] = await tx<{ id: string }[]>`
        select id from public.survey_questions order by sort_order asc limit 1
      `;
      await tx`
        insert into public.survey_options (question_id, label, sort_order)
        values (${surveyQuestion!.id}, 'Probe survey option', 999)
      `;
      await tx`
        insert into public.profile_answers (profile_id, question_id, selected_values)
        values (${user!.id}, ${surveyQuestion!.id}, array['Probe survey option']::text[])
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
        insert into public.application_drafts (email, first_name, last_name, location, country_code, introduction)
        values ('draft@example.org', 'Alan', 'Turing', 'London', 'GB', 'Interested in adult development.')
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
        values ('suppressed@example.org', 'broadcast', 'ManualSuppression', 'Recipient')
      `;
      await tx`
        insert into public.contact_submissions (first_name, last_name, email, message)
        values ('Ada', 'Lovelace', 'ada@example.org', 'Hello from the test suite.')
      `;
      await tx`
        insert into public.auth_events (kind, method, outcome, email, user_id)
        values ('sign_in', 'email_link', 'succeeded', 'rls-test@example.org', ${user!.id})
      `;
      const [desire, relatedDesire] = await tx<{ id: string }[]>`
        insert into public.desires (author_id, title)
        values (${user!.id}, 'Probe desire'), (${other!.id}, 'Related probe desire')
        returning id
      `;
      await tx`
        insert into public.desire_votes (desire_id, profile_id)
        values (${desire!.id}, ${other!.id})
      `;
      await tx`
        insert into public.desire_links (from_desire_id, to_desire_id, created_by)
        values (${desire!.id}, ${relatedDesire!.id}, ${user!.id})
      `;
      await tx`
        insert into public.desire_comments (desire_id, author_id, body)
        values (${desire!.id}, ${other!.id}, 'Probe comment')
      `;
      const [event] = await tx<{ id: string }[]>`
        insert into public.events (title, starts_at, duration_minutes, time_zone, host_id)
        values ('Probe salon', now() + interval '7 days', 60, 'America/New_York', ${user!.id})
        returning id
      `;
      await tx`
        insert into public.event_cohosts (event_id, profile_id)
        values (${event!.id}, ${other!.id})
      `;
      await tx`
        insert into public.event_rsvps (event_id, profile_id)
        values (${event!.id}, ${other!.id})
      `;
      await tx`
        insert into public.member_calendar_tokens (profile_id, token)
        values (${user!.id}, 'probe-token')
      `;

      await tx`insert into public.deleted_accounts (user_id) values (gen_random_uuid())`;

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
