import { describe, expect, test } from "vitest";

import { hasConnectedAlumni } from "./directory.server";
import { connectTestDb, testDbReachable } from "./test-db";

const describeDb = (await testDbReachable()) ? describe : describe.skip;

describeDb("the Network Map's Alumni layer, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("has someone to show only while an unclaimed archive member has a connection", async () => {
    await inRolledBackTransaction(async (tx) => {
      // The local seed connects one archive member; start from none.
      await tx`delete from public.connections where source_archive_id is not null or target_archive_id is not null`;
      expect(await hasConnectedAlumni(tx)).toBe(false);

      const [archive] = await tx<{ id: string }[]>`
        insert into public.user_archive (legacy_id, email, display_name)
        values ('alumni-layer-test', 'alumni-layer@example.org', 'Ada Archive')
        returning id
      `;
      const [peer] = await tx<{ id: string }[]>`
        insert into auth.users (id, email, aud, role)
        values (gen_random_uuid(), 'alumni-peer@example.org', 'authenticated', 'authenticated')
        returning id
      `;
      await tx`insert into public.profiles (id, email, display_name, status) values (${peer!.id}, 'alumni-peer@example.org', 'Pat Peer', 'active')`;
      await tx`
        insert into public.connections (source_archive_id, target_profile_id, strength, reason)
        values (${archive!.id}, ${peer!.id}, 2, 'Old friends')
      `;
      expect(await hasConnectedAlumni(tx)).toBe(true);

      // A claimed record is a member now, not alumni.
      await tx`update public.user_archive set claimed_by_user_id = ${peer!.id} where id = ${archive!.id}`;
      expect(await hasConnectedAlumni(tx)).toBe(false);
    });
  });
});
