import { describe, expect, test } from "vitest";

import type { Db } from "./db.server";
import { loadDirectoryData, loadNetworkMapData, saveMemberConnection } from "./directory.server";

function createQueryStub(responses: unknown[][] = []) {
  const queries: { sql: string; values: unknown[] }[] = [];
  let idx = 0;

  const tag = (strings: TemplateStringsArray, ...values: unknown[]) => {
    queries.push({ sql: strings.join("?").replace(/\s+/g, " ").trim(), values });
    const result = responses[idx] ?? [];
    idx++;
    return Promise.resolve(result);
  };

  const db = new Proxy(tag, {
    get(target, prop) {
      if (prop === "begin") {
        return async (work: (tx: Db) => Promise<unknown>) => work(db as unknown as Db);
      }
      return Reflect.get(target, prop);
    },
  }) as unknown as Db;

  return { db, queries };
}

describe("loadDirectoryData privacy boundaries (DIR-1, MIG-2)", () => {
  test("queries only active visible profiles and excludes user_archive and private_member_addresses", async () => {
    const viewerId = "11111111-1111-4111-8111-111111111111";
    const { db, queries } = createQueryStub([
      [
        {
          id: viewerId,
          firstName: "Ada",
          lastName: "Lovelace",
          displayName: "Ada Lovelace",
          avatarR2Key: null,
          shortBio: "Mathematician",
          location: "London",
          countryCode: "GB",
          timeZone: "Europe/London",
          email: null,
          contactLinks: [],
          allowDirectMessages: true,
        },
      ],
      [], // answers
      [], // affiliations
      [], // orgs
      [], // connections
    ]);

    const data = await loadDirectoryData(db, viewerId);
    expect(data.members).toHaveLength(1);
    expect(queries.some((q) => q.sql.includes("user_archive"))).toBe(false);
    expect(queries.some((q) => q.sql.includes("private_member_addresses"))).toBe(false);
    expect(queries[0]?.sql).toContain("p.status = 'active'");
  });
});

describe("loadNetworkMapData Alumni & Organization toggles (NET-4, NET-5)", () => {
  test("redacts unclaimed user_archive rows via toPublicAlumniMapNode when includeAlumni is true", async () => {
    const viewerId = "11111111-1111-4111-8111-111111111111";
    const archiveId = "99999999-9999-4999-8999-999999999999";

    const { db, queries } = createQueryStub([
      [
        {
          id: viewerId,
          firstName: "Ada",
          lastName: "Lovelace",
          displayName: "Ada Lovelace",
          avatarR2Key: null,
          shortBio: null,
          location: "London",
          countryCode: "GB",
          timeZone: "Europe/London",
          email: null,
          contactLinks: [],
          allowDirectMessages: true,
        },
      ], // members
      [], // answers
      [], // affiliations
      [], // orgs
      [], // viewerConnections
      [], // memberConns
      [{ id: archiveId, displayName: "Past Steward", firstName: "Past", avatarR2Key: null, countryCode: "CA" }], // archiveRows
      [{ archiveId, answerValues: ["Kegan", "past@secret.org"] }], // legacy_survey_attributes
      [
        {
          sourceProfileId: viewerId,
          sourceArchiveId: null,
          targetProfileId: null,
          targetArchiveId: archiveId,
          strength: 3,
          reason: "Co-hosted Salon",
        },
      ], // archive edges
    ]);

    const mapData = await loadNetworkMapData(db, viewerId, {
      includeAlumni: true,
      includeOrganizations: false,
    });

    expect(mapData.alumniCount).toBe(1);
    expect(mapData.edges).toHaveLength(1);
    const alumniNode = mapData.nodes.find((n) => n.nodeKind === "alumni");
    expect(alumniNode?.id).toBe(`archive:${archiveId}`);
    expect(alumniNode?.tags).toEqual(["Kegan"]);
    expect(JSON.stringify(mapData)).not.toContain("past@secret.org");
    const archiveSelect = queries.find((q) => q.sql.includes("from public.user_archive ua"));
    expect(archiveSelect?.sql).not.toContain("ua.email");
    expect(archiveSelect?.sql).not.toContain("ua.location");
  });
});

describe("saveMemberConnection guards", () => {
  test("rejects self-loops and non-UUID targets before querying", async () => {
    const { db, queries } = createQueryStub();
    const selfRes = await saveMemberConnection(
      db,
      "11111111-1111-4111-8111-111111111111",
      "11111111-1111-4111-8111-111111111111",
      3,
      "Note",
    );
    expect(selfRes.ok).toBe(false);
    expect(queries).toHaveLength(0);
  });
});
