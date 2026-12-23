import { expect, test } from "vitest";

import { saveOwnProfileEditorData } from "./profiles.server";
import type { ContactLink, ParsedProfileEdit } from "./survey";
import { addMember, connectTestDb, describeDb } from "./test-db";

describeDb("saving one's own profile against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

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
    await inRolledBackTransaction(async (tx) => {
      const userId = await addMember(tx, "profile-save@example.org");
      const readLinks = async () => {
        const [row] = await tx<{ type: string; links: unknown }[]>`
          select jsonb_typeof(contact_links) as type, contact_links as links
          from public.profiles where id = ${userId}
        `;
        return row!;
      };

      await saveOwnProfileEditorData(tx, userId, edit([]), [], {});
      expect(await readLinks()).toMatchObject({ type: "array", links: [] });

      const links: ContactLink[] = [{ kind: "website", label: "My site", url: "https://example.org" }];
      await saveOwnProfileEditorData(tx, userId, edit(links), [], {});
      expect(await readLinks()).toMatchObject({ type: "array", links });
    });
  });
});
