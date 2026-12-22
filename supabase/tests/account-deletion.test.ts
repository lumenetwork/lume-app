import postgres from "postgres";
import { afterAll, describe, expect, test } from "vitest";

import { canReachLocalDb, LOCAL_DATABASE_URL } from "../local";

const dbUrl = process.env.DATABASE_URL ?? LOCAL_DATABASE_URL;
const requireDb = Boolean(process.env.CI || process.env.REQUIRE_DB);
const reachable = requireDb ? true : await canReachLocalDb(dbUrl);
const describeDb = reachable ? describe : describe.skip;

describeDb("deleting a member's account", () => {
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

  test("keeps records other members share, with the reference cleared", async () => {
    await inRolledBackTransaction(async (tx) => {
      const [leaver, stayer] = await tx<{ id: string }[]>`
        insert into auth.users (id, email, aud, role)
        values
          (gen_random_uuid(), 'leaver@example.org', 'authenticated', 'authenticated'),
          (gen_random_uuid(), 'stayer@example.org', 'authenticated', 'authenticated')
        returning id
      `;
      await tx`
        insert into public.profiles (id, email, display_name, status)
        values
          (${leaver!.id}, 'leaver@example.org', 'Leaver', 'active'),
          (${stayer!.id}, 'stayer@example.org', 'Stayer', 'active')
      `;

      const [media] = await tx<{ id: string }[]>`
        insert into public.media_objects (r2_key, uploader_id, scope, filename, mime_type, byte_size)
        values ('00000000-0000-4000-8000-0000000000aa.png', ${leaver!.id}, 'members', 'a.png', 'image/png', 64)
        returning id
      `;
      const [event] = await tx<{ id: string }[]>`
        insert into public.events (title, starts_at, duration_minutes, time_zone, host_id)
        values ('Salon', now() + interval '1 day', 60, 'UTC', ${leaver!.id})
        returning id
      `;
      await tx`insert into public.event_rsvps (event_id, profile_id) values (${event!.id}, ${stayer!.id})`;
      const [desire] = await tx<{ id: string }[]>`
        insert into public.desires (author_id, title) values (${leaver!.id}, 'A wish') returning id
      `;
      await tx`insert into public.desire_votes (desire_id, profile_id) values (${desire!.id}, ${stayer!.id})`;
      await tx`
        insert into public.desire_comments (desire_id, author_id, body)
        values (${desire!.id}, ${stayer!.id}, 'Me too')
      `;
      const [invite] = await tx<{ id: string }[]>`
        insert into public.invites (code, created_by, expires_at, redeemed_by, redeemed_at)
        values ('LEAVER0001', ${leaver!.id}, now() + interval '7 days', ${stayer!.id}, now())
        returning id
      `;
      const [audit] = await tx<{ id: string }[]>`
        insert into public.role_audit_log (profile_id, role_key, role_name, action, actor_id)
        values (${leaver!.id}, 'admin', 'Admin', 'granted', ${stayer!.id})
        returning id
      `;

      await tx`delete from auth.users where id = ${leaver!.id}`;

      // Restoring an older backup reads this list, to delete the account again.
      expect(await tx`select 1 from public.deleted_accounts where user_id = ${leaver!.id}`).toHaveLength(1);

      const [eventAfter] = await tx`select host_id from public.events where id = ${event!.id}`;
      expect(eventAfter).toEqual({ host_id: null });
      expect(await tx`select 1 from public.event_rsvps where event_id = ${event!.id}`).toHaveLength(1);

      const [desireAfter] = await tx`select author_id from public.desires where id = ${desire!.id}`;
      expect(desireAfter).toEqual({ author_id: null });
      expect(await tx`select 1 from public.desire_votes where desire_id = ${desire!.id}`).toHaveLength(1);
      expect(await tx`select 1 from public.desire_comments where desire_id = ${desire!.id}`).toHaveLength(1);

      const [inviteAfter] = await tx`select created_by, redeemed_by from public.invites where id = ${invite!.id}`;
      expect(inviteAfter).toEqual({ created_by: null, redeemed_by: stayer!.id });

      const [auditAfter] = await tx`select profile_id, actor_id from public.role_audit_log where id = ${audit!.id}`;
      expect(auditAfter).toEqual({ profile_id: null, actor_id: stayer!.id });

      const [mediaAfter] = await tx`select uploader_id from public.media_objects where id = ${media!.id}`;
      expect(mediaAfter).toEqual({ uploader_id: null });
    });
  });

  test("clears photo references when their media record goes", async () => {
    await inRolledBackTransaction(async (tx) => {
      const [member] = await tx<{ id: string }[]>`
        insert into auth.users (id, email, aud, role)
        values (gen_random_uuid(), 'photo@example.org', 'authenticated', 'authenticated')
        returning id
      `;
      const key = "00000000-0000-4000-8000-0000000000bb.png";
      await tx`
        insert into public.media_objects (r2_key, scope, filename, mime_type, byte_size)
        values (${key}, 'members', 'b.png', 'image/png', 64)
      `;
      await tx`
        insert into public.profiles (id, email, display_name, avatar_r2_key)
        values (${member!.id}, 'photo@example.org', 'Photo', ${key})
      `;
      await expect(
        tx.savepoint((sp) => sp`
          insert into public.organizations (slug, name, logo_r2_key)
          values ('no-such-logo', 'No Such Logo', '00000000-0000-4000-8000-0000000000cc.png')
        `),
      ).rejects.toThrow(/foreign key/);

      await tx`delete from public.media_objects where r2_key = ${key}`;
      const [profile] = await tx`select avatar_r2_key from public.profiles where id = ${member!.id}`;
      expect(profile).toEqual({ avatar_r2_key: null });
    });
  });
});
