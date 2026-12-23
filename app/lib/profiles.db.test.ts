import { expect, test } from "vitest";

import type { ContactLink } from "./contact-links";
import type { Db } from "./db.server";
import { createOrganization } from "./organizations.server";
import type { ParsedProfileEdit } from "./profile-form";
import {
  getMemberProfileView,
  getOwnProfileEditorData,
  saveOwnPrivateAddress,
  saveOwnProfileEditorData,
} from "./profiles.server";
import { listSurveyQuestions } from "./survey.server";
import { addMember, connectTestDb, describeDb } from "./test-db";

const edit = (changes: Partial<ParsedProfileEdit> = {}): ParsedProfileEdit => ({
  firstName: "Pro",
  lastName: "File",
  location: "Seattle",
  countryCode: "US",
  timeZone: "UTC",
  shortBio: null,
  introduction: "Testing the profile save.",
  avatarR2Key: null,
  showEmail: false,
  contactLinks: [],
  affiliations: [],
  ...changes,
});

async function addImage(tx: Db, key: string, uploaderId: string, scope: "members" | "admin") {
  await tx`
    insert into public.media_objects (r2_key, uploader_id, scope, filename, mime_type, byte_size)
    values (${key}, ${uploaderId}, ${scope}, 'a.png', 'image/png', 64)
  `;
}

describeDb("editing one's own profile, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("what's saved comes back in the editor and on the profile page", async () => {
    await inRolledBackTransaction(async (tx) => {
      const id = await addMember(tx, "profile-save@example.org");
      const created = await createOrganization(tx, id, {
        name: "Round Trip Institute",
        websiteUrl: "https://example.org",
        description: "",
        logoR2Key: null,
      });
      if (!created.ok) throw new Error(created.error);
      const questions = await listSurveyQuestions(tx);
      const lineages = questions.find((q) => q.questionKey === "theoretical_lineages")!;
      const links: ContactLink[] = [{ kind: "website", label: "My site", url: "https://example.org/" }];
      const answers = { [lineages.id]: { selectedValues: ["Integral"], textValue: "", otherText: "Zen" } };

      await saveOwnProfileEditorData(
        tx,
        id,
        edit({ contactLinks: links, affiliations: [{ organizationId: created.organization.id, roleTitle: "Founder" }] }),
        questions,
        answers,
      );

      const editor = (await getOwnProfileEditorData(tx, id))!;
      expect(editor.profile).toMatchObject({ firstName: "Pro", lastName: "File", timeZone: "UTC", contactLinks: links });
      expect(editor.affiliations).toMatchObject([{ name: "Round Trip Institute", roleTitle: "Founder" }]);
      expect(editor.answers[lineages.id]).toEqual(answers[lineages.id]);
      expect(editor.organizations.map((o) => o.id)).toContain(created.organization.id);

      const view = (await getMemberProfileView(tx, id))!;
      expect(view).toMatchObject({ displayName: "Pro File", email: null, contactLinks: links });
      expect(view.affiliations).toEqual(editor.affiliations);
      expect(view.surveySections).toMatchObject([
        { questionKey: "theoretical_lineages", selectedValues: ["Integral"], otherText: "Zen" },
      ]);

      // Their email shows only once they say so, and unanswered questions never do.
      await saveOwnProfileEditorData(tx, id, edit({ showEmail: true }), questions, { [lineages.id]: { selectedValues: [], textValue: "  ", otherText: "" } });
      expect(await getMemberProfileView(tx, id)).toMatchObject({ email: "profile-save@example.org", surveySections: [] });

      // Saving without them removes them.
      await saveOwnProfileEditorData(tx, id, edit(), [], {});
      expect(await getOwnProfileEditorData(tx, id)).toMatchObject({ affiliations: [], profile: { contactLinks: [] } });
    });
  });

  test("a photo must be the member's own upload or shared with members", async () => {
    await inRolledBackTransaction(async (tx) => {
      const id = await addMember(tx, "avatar@example.org");
      const other = await addMember(tx, "avatar-other@example.org");
      const own = "00000000-0000-4000-8000-00000000a001.png";
      const shared = "00000000-0000-4000-8000-00000000a002.png";
      const priv = "00000000-0000-4000-8000-00000000a003.png";
      await addImage(tx, own, id, "admin");
      await addImage(tx, shared, other, "members");
      await addImage(tx, priv, other, "admin");
      const savedAs = async (avatarR2Key: string) => {
        await saveOwnProfileEditorData(tx, id, edit({ avatarR2Key }), [], {});
        return (await getOwnProfileEditorData(tx, id))!.profile.avatarR2Key;
      };

      expect(await savedAs(own)).toBe(own);
      expect(await savedAs(shared)).toBe(shared);
      expect(await savedAs(priv)).toBeNull();
      expect(await savedAs("00000000-0000-4000-8000-00000000a004.png")).toBeNull();
    });
  });

  test("the private address is only in the member's own editor, and an empty one shows no country", async () => {
    await inRolledBackTransaction(async (tx) => {
      const id = await addMember(tx, "address@example.org");
      const address = {
        addressLine1: "1 Quiet Lane",
        addressLine2: "",
        city: "Porto",
        stateRegion: "",
        postalCode: "4000",
        countryCode: "PT",
      };
      await saveOwnPrivateAddress(tx, id, address);
      expect((await getOwnProfileEditorData(tx, id))!.privateAddress).toEqual(address);
      expect(JSON.stringify(await getMemberProfileView(tx, id))).not.toContain("Quiet Lane");

      await saveOwnPrivateAddress(tx, id, { ...address, addressLine1: "", city: "" });
      expect((await getOwnProfileEditorData(tx, id))!.privateAddress.countryCode).toBe("");
    });
  });
});

describeDb("a member's profile page, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("shows only active members, and their old posts and resources newest first unless they hide them", async () => {
    await inRolledBackTransaction(async (tx) => {
      const id = await addMember(tx, "activity@example.org");
      const gone = await addMember(tx, "activity-gone@example.org", { status: "deactivated" });
      expect(await getMemberProfileView(tx, gone)).toBeNull();

      const [thread] = await tx<{ id: string }[]>`
        insert into public.legacy_forum_threads (legacy_id, title, slug) values ('activity-t', 'On edges', 'on-edges') returning id
      `;
      await tx`
        insert into public.legacy_forum_posts (legacy_id, thread_id, author_profile_id, body_markdown, legacy_created_at)
        values ('activity-p', ${thread!.id}, ${id}, ${"x".repeat(300)}, '2020-01-01'),
               ('activity-undated', ${thread!.id}, ${id}, 'Imported without a date', null)
      `;
      await tx`
        insert into public.legacy_resources (legacy_id, title, summary, author_profile_id, legacy_published_at)
        values ('activity-r', 'A paper', 'Worth reading', ${id}, '2021-01-01')
      `;

      const view = (await getMemberProfileView(tx, id))!;
      expect(view.activityItems).toMatchObject([
        { kind: "resource", title: "A paper", excerpt: "Worth reading" },
        { kind: "forum_post", title: "On edges", excerpt: "x".repeat(200) },
      ]);

      await tx`insert into public.member_preferences (profile_id, show_activity) values (${id}, false)`;
      expect(await getMemberProfileView(tx, id)).toMatchObject({ showActivity: false, activityItems: [] });
    });
  });
});

describeDb("adding an organization, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("reuses one of the same name in any case, and refuses an unsafe website", async () => {
    await inRolledBackTransaction(async (tx) => {
      const id = await addMember(tx, "org-maker@example.org");
      const add = (name: string, websiteUrl: string | null = null) =>
        createOrganization(tx, id, { name, websiteUrl, description: "  A place  ", logoR2Key: null });

      const first = await add(" Fresh Institute ");
      expect(first).toMatchObject({ ok: true, organization: { name: "Fresh Institute", description: "A place" } });
      expect(await add("fresh institute")).toEqual(first);
      expect(await add("Another", "javascript:alert(1)")).toMatchObject({ ok: false });
      expect(await add("x")).toMatchObject({ ok: false });
    });
  });
});
