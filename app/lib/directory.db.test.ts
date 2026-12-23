import { expect, test } from "vitest";

import { connectionFormAction } from "./connection-form.server";
import type { Db } from "./db.server";
import { loadDirectoryData } from "./directory.server";
import { deleteMemberConnection, saveMemberConnection } from "./connections.server";
import { hasConnectedAlumni, loadNetworkMapData } from "./network-map.server";
import { addMember, connectTestDb, describeDb } from "./test-db";
import { createTestContext, postTo } from "./test-services";

async function addArchive(tx: Db, legacyId: string, displayName: string) {
  const [archive] = await tx<{ id: string }[]>`
    insert into public.user_archive (legacy_id, email, display_name, location, country_code)
    values (${legacyId}, ${`${legacyId}@example.org`}, ${displayName}, '1 Private Street', 'CA')
    returning id
  `;
  return archive!.id;
}

async function addOrganization(tx: Db, name: string, memberIds: string[]) {
  const [org] = await tx<{ id: string }[]>`
    insert into public.organizations (slug, name) values (${name.toLowerCase().replace(/ /g, "-")}, ${name}) returning id
  `;
  for (const id of memberIds) {
    await tx`
      insert into public.profile_organizations (profile_id, organization_id, role_title)
      values (${id}, ${org!.id}, 'Faculty')
    `;
  }
  return org!.id;
}

async function answer(tx: Db, profileId: string, questionKey: string, values: string[], text = "", other = "") {
  await tx`
    insert into public.profile_answers (profile_id, question_id, selected_values, text_value, other_text)
    select ${profileId}, id, ${values}::text[], ${text}, ${other} from public.survey_questions where question_key = ${questionKey}
  `;
}

describeDb("the member directory, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("lists active members who show in it, and always the viewer", async () => {
    await inRolledBackTransaction(async (tx) => {
      const viewer = await addMember(tx, "dir-viewer@example.org");
      const shown = await addMember(tx, "dir-shown@example.org");
      const hidden = await addMember(tx, "dir-hidden@example.org");
      const pending = await addMember(tx, "dir-pending@example.org", { status: "pending" });
      await tx`
        insert into public.member_preferences (profile_id, show_in_directory) values (${hidden}, false), (${viewer}, false)
      `;

      const ids = (await loadDirectoryData(tx, viewer)).members.map((m) => m.id);
      expect(ids).toEqual(expect.arrayContaining([viewer, shown]));
      expect(ids).not.toContain(hidden);
      expect(ids).not.toContain(pending);
    });
  });

  test("a member's card has their survey answers by kind, organizations, and email only if they show it", async () => {
    await inRolledBackTransaction(async (tx) => {
      const viewer = await addMember(tx, "card-viewer@example.org");
      const id = await addMember(tx, "card@example.org", { firstName: "Cara", lastName: "Card", displayName: "" });
      await answer(tx, id, "practices_modalities", ["Coaching"], "", "Clowning");
      await answer(tx, id, "skills_offerings", ["Coaching"]);
      await answer(tx, id, "growing_edge", [], " Listening ");
      const orgId = await addOrganization(tx, "Card Institute", [id]);

      const card = async () => (await loadDirectoryData(tx, viewer)).members.find((m) => m.id === id)!;
      expect(await card()).toMatchObject({
        displayName: "Cara Card",
        firstName: "Cara",
        email: null,
        practices: ["Coaching", "Clowning"],
        skillsOfferings: ["Coaching"],
        growingEdge: "Listening",
        allTags: ["Coaching", "Clowning"],
        organizationNames: ["Card Institute"],
        affiliations: [{ organizationId: orgId, name: "Card Institute", roleTitle: "Faculty" }],
      });
      await tx`update public.profiles set show_email = true where id = ${id}`;
      expect((await card()).email).toBe("card@example.org");

      const data = await loadDirectoryData(tx, viewer);
      expect(data.availableTags).toEqual(expect.arrayContaining(["Clowning", "Coaching"]));
      expect(data.viewerMember!.id).toBe(viewer);
      expect(data.organizations.find((o) => o.id === orgId)!.members).toEqual([
        { id, displayName: "Cara Card", roleTitle: "Faculty", avatarR2Key: null },
      ]);
    });
  });
});

describeDb("logging a connection, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("saves, updates and removes the viewer's own side of it", async () => {
    await inRolledBackTransaction(async (tx) => {
      const viewer = await addMember(tx, "conn-viewer@example.org");
      const peer = await addMember(tx, "conn-peer@example.org");
      const other = await addMember(tx, "conn-other@example.org");
      const withOthers = { strength: 1, reason: "Pod" };
      await saveMemberConnection(tx, viewer, other, withOthers);
      await saveMemberConnection(tx, other, peer, withOthers);
      const mine = async () => (await loadDirectoryData(tx, viewer)).viewerConnections[peer];

      expect(await saveMemberConnection(tx, viewer, peer, { strength: 2, reason: "Met at a Salon" })).toBe(true);
      expect(await saveMemberConnection(tx, viewer, peer, { strength: 4, reason: "Co-hosts now" })).toBe(true);
      expect(await mine()).toEqual({ strength: 4, reason: "Co-hosts now" });

      await saveMemberConnection(tx, peer, viewer, { strength: 1, reason: "Barely" });
      await deleteMemberConnection(tx, viewer, peer);
      expect(await mine()).toBeUndefined();
      expect((await loadDirectoryData(tx, viewer)).incomingConnections[peer]).toEqual({ strength: 1, reason: "Barely" });

      expect((await loadDirectoryData(tx, viewer)).viewerConnections).toEqual({ [other]: withOthers });
      expect((await loadDirectoryData(tx, other)).viewerConnections).toEqual({ [peer]: withOthers });
    });
  });

  test("needs another active member", async () => {
    await inRolledBackTransaction(async (tx) => {
      const viewer = await addMember(tx, "conn-viewer@example.org");
      const gone = await addMember(tx, "conn-gone@example.org", { status: "deactivated" });
      const connection = { strength: 2, reason: "" };
      expect(await saveMemberConnection(tx, viewer, gone, connection)).toBe(false);
      expect(await saveMemberConnection(tx, viewer, viewer, connection)).toBe(false);
    });
  });

  test("the form saves, removes, and says what's wrong", async () => {
    await inRolledBackTransaction(async (tx) => {
      const viewer = await addMember(tx, "conn-viewer@example.org");
      const targetProfileId = await addMember(tx, "conn-peer@example.org");
      const post = (fields: Record<string, string>) =>
        postTo(({ request }: { request: Request }) => connectionFormAction(request, tx, viewer, "Saved."), fields, createTestContext());
      const save = { intent: "save_connection", targetProfileId, strength: "3", reason: "Pod" };

      expect(await post(save)).toEqual({ status: 200, data: { connectionStatus: "Saved." } });
      expect(await post({ ...save, strength: "5" })).toMatchObject({ status: 400 });
      expect(await post({ ...save, targetProfileId: viewer })).toMatchObject({ status: 404 });
      expect(await post({ intent: "delete_connection", targetProfileId })).toMatchObject({ status: 200 });
      expect((await loadDirectoryData(tx, viewer)).viewerConnections).toEqual({});
    });
  });
});

describeDb("the Network Map, against Postgres", () => {
  const { inRolledBackTransaction } = connectTestDb();

  test("draws one line per pair of members, at the stronger depth, with both reasons", async () => {
    await inRolledBackTransaction(async (tx) => {
      const a = await addMember(tx, "map-a@example.org");
      const b = await addMember(tx, "map-b@example.org");
      const gone = await addMember(tx, "map-gone@example.org", { status: "deactivated" });
      await tx`
        insert into public.connections (source_profile_id, target_profile_id, strength, reason)
        values (${a}, ${b}, 2, 'Pod'), (${b}, ${a}, 3, 'Salon'), (${a}, ${gone}, 4, 'Old friends')
      `;
      const { nodes, edges } = await loadNetworkMapData(tx, a, { includeAlumni: false, includeOrganizations: false });

      expect(nodes.filter((n) => n.isMe).map((n) => n.id)).toEqual([a]);
      const mine = edges.filter((e) => [e.source, e.target].includes(a));
      expect(mine).toHaveLength(1);
      expect(mine[0]!.weight).toBe(3);
      expect(mine[0]!.reason.split(" | ").sort()).toEqual(["Pod", "Salon"]);

      // The line runs the same way whoever logged it, since its curve comes from its ends.
      for (const [source, target] of [[a, b], [b, a]] as const) {
        await tx`delete from public.connections where ${a} in (source_profile_id, target_profile_id)`;
        await saveMemberConnection(tx, source, target, { strength: 3, reason: "Pod" });
        const { edges: again } = await loadNetworkMapData(tx, a, { includeAlumni: false, includeOrganizations: false });
        expect(again.find((e) => [e.source, e.target].includes(a))).toMatchObject({ source: mine[0]!.source, target: mine[0]!.target });
      }
    });
  });

  test("adds organizations and alumni only when asked, and nothing private about alumni", async () => {
    await inRolledBackTransaction(async (tx) => {
      const viewer = await addMember(tx, "layers@example.org");
      const orgId = await addOrganization(tx, "Layer Institute", [viewer]);
      const archiveId = await addArchive(tx, "layers-alum", "Ada Alum");
      const unconnected = await addArchive(tx, "layers-loner", "Lou Loner");
      await tx`
        insert into public.connections (source_archive_id, target_profile_id, strength, reason)
        values (${archiveId}, ${viewer}, 2, 'Old friends')
      `;
      await tx`
        insert into public.legacy_survey_attributes (archive_id, legacy_source, question_key, question_label, answer_values)
        values (${archiveId}, 'sumapp', 'lineages', 'Lineages', array['Kegan', 'ada@secret.example'])
      `;
      const load = (includeAlumni: boolean, includeOrganizations: boolean) =>
        loadNetworkMapData(tx, viewer, { includeAlumni, includeOrganizations });

      expect((await load(false, false)).nodes.every((n) => n.nodeKind === "member")).toBe(true);

      const data = await load(true, true);
      const ids = data.nodes.map((n) => n.id);
      expect(ids).toEqual(expect.arrayContaining([`archive:${archiveId}`, `org:${orgId}`]));
      expect(ids).not.toContain(`archive:${unconnected}`);
      expect(JSON.stringify(data)).not.toMatch(/Private Street|layers-alum@|secret/);
      expect(data.nodes.find((n) => n.nodeKind === "alumni" && n.name === "Ada Alum")!.tags).toEqual(["Kegan"]);
      expect(data.alumniCount).toBe(data.nodes.filter((n) => n.nodeKind === "alumni").length);
      const [source, target] = [`archive:${archiveId}`, viewer].sort();
      expect(data.edges).toEqual(
        expect.arrayContaining([
          { source, target, weight: 2, reason: "Old friends" },
          { source: viewer, target: `org:${orgId}`, weight: 2, reason: "Faculty", isOrgEdge: true },
        ]),
      );
    });
  });

  test("has alumni to show only while an unclaimed archive member has a connection", async () => {
    await inRolledBackTransaction(async (tx) => {
      // The local seed connects one archive member; start from none.
      await tx`delete from public.connections where source_archive_id is not null or target_archive_id is not null`;
      expect(await hasConnectedAlumni(tx)).toBe(false);

      const archiveId = await addArchive(tx, "alumni-layer", "Ada Archive");
      const peer = await addMember(tx, "alumni-peer@example.org");
      await tx`
        insert into public.connections (source_archive_id, target_profile_id, strength, reason)
        values (${archiveId}, ${peer}, 2, 'Old friends')
      `;
      expect(await hasConnectedAlumni(tx)).toBe(true);

      // A claimed record is a member now, not alumni.
      await tx`update public.user_archive set claimed_by_user_id = ${peer} where id = ${archiveId}`;
      expect(await hasConnectedAlumni(tx)).toBe(false);
    });
  });
});
