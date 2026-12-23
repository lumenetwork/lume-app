import { expect, test } from "vitest";

import { hasConnectedAlumni } from "./directory.server";
import { addMember, connectTestDb, describeDb } from "./test-db";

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
      const peer = await addMember(tx, "alumni-peer@example.org");
      await tx`
        insert into public.connections (source_archive_id, target_profile_id, strength, reason)
        values (${archive!.id}, ${peer}, 2, 'Old friends')
      `;
      expect(await hasConnectedAlumni(tx)).toBe(true);

      // A claimed record is a member now, not alumni.
      await tx`update public.user_archive set claimed_by_user_id = ${peer} where id = ${archive!.id}`;
      expect(await hasConnectedAlumni(tx)).toBe(false);
    });
  });
});
