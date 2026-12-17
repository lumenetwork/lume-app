import { describe, expect, test } from "vitest";

import type { Db } from "./db.server";
import { saveOwnProfileEditorData } from "./profiles.server";
import type { ContactLink, ParsedProfileEdit } from "./survey";
import { connectTestDb, testDbReachable } from "./test-db";

const describeDb = (await testDbReachable()) ? describe : describe.skip;

describeDb("saving one's own profile against Postgres", () => {
  // saveOwnProfileEditorData opens its own transaction, which can't nest inside a rolled-back one,
  // so the test uses the connection directly and deletes its account afterwards.
  const { sql } = connectTestDb();
  const db = sql as unknown as Db;

  const edit = (contactLinks: ContactLink[]): ParsedProfileEdit => ({
    firstName: "Pro",
    lastName: "File",
    location: "Seattle",
    countryCode: "US",
    timeZone: "UTC",
    shortBio: null,
    introduction: "Testing the profile save.",
    avatarR2Key: null,
    showEmail: false,
    contactLinks,
    affiliations: [],
  });

  test("stores contact links as a JSON array, empty or not", async () => {
    const [user] = await sql<{ id: string }[]>`
      insert into auth.users (id, email, aud, role)
      values (gen_random_uuid(), 'profile-save@example.org', 'authenticated', 'authenticated')
      returning id
    `;
    try {
      await sql`
        insert into public.profiles (id, email, display_name, status)
        values (${user!.id}, 'profile-save@example.org', 'Saver', 'active')
      `;
      const readLinks = async () => {
        const [row] = await sql<{ type: string; links: unknown }[]>`
          select jsonb_typeof(contact_links) as type, contact_links as links
          from public.profiles where id = ${user!.id}
        `;
        return row!;
      };

      await saveOwnProfileEditorData(db, user!.id, edit([]), [], {});
      expect(await readLinks()).toMatchObject({ type: "array", links: [] });

      const links: ContactLink[] = [{ kind: "website", label: "My site", url: "https://example.org" }];
      await saveOwnProfileEditorData(db, user!.id, edit(links), [], {});
      expect(await readLinks()).toMatchObject({ type: "array", links });
    } finally {
      await sql`delete from auth.users where id = ${user!.id}`;
    }
  });
});
