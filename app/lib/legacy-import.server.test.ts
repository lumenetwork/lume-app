import { describe, expect, test } from "vitest";

import type { Db } from "./db.server";
import { deterministicMediaKey } from "./legacy-import";
import {
  executeLegacyLumeImport,
  executeSumAppImport,
  rehostLegacyAvatar,
  transferArchiveOwnership,
} from "./legacy-import.server";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);

function createRecordingDb(responses: Record<string, unknown>[][] = []) {
  const queries: string[] = [];
  let idx = 0;

  const tag = (strings: TemplateStringsArray) => {
    queries.push(strings.join("?").replace(/\s+/g, " ").trim());
    const result = responses[idx] ?? [];
    idx++;
    return Promise.resolve(result);
  };

  const mockDb = new Proxy(tag, {
    get(target, prop) {
      if (prop === "begin") {
        return async (work: (tx: Db) => Promise<unknown>) => work(mockDb as unknown as Db);
      }
      return Reflect.get(target, prop);
    },
  }) as unknown as Db;

  return { db: mockDb, queries };
}

describe("rehostLegacyAvatar", () => {
  test("validates HTTPS, checks image magic bytes, and uploads to deterministic R2 key", async () => {
    const uploads: { key: string; contentType: string; byteSize: number }[] = [];
    const fetchOk: typeof fetch = async () =>
      new Response(PNG_BYTES, { status: 200, headers: { "content-type": "image/png" } });

    const saved = await rehostLegacyAvatar("https://cdn.example.org/u/42", "lume_sql", "42", {
      fetchFn: fetchOk,
      putObject: async ({ key, body, contentType }) => {
        uploads.push({ key, contentType, byteSize: body.byteLength });
      },
    });

    expect(saved).toEqual({
      r2Key: deterministicMediaKey("avatar", "lume_sql", "42", "png"),
      filename: "lume_sql-42.png",
      mimeType: "image/png",
      byteSize: PNG_BYTES.byteLength,
    });
    expect(uploads).toHaveLength(1);
  });

  test("rejects private URLs, non-HTTPS schemes, and invalid magic bytes", async () => {
    const uploads: unknown[] = [];
    const fetchFakeHtml: typeof fetch = async () =>
      new Response("<html>not an image</html>", { status: 200, headers: { "content-type": "image/png" } });

    expect(
      await rehostLegacyAvatar("http://127.0.0.1/avatar.png", "lume_sql", "1", {
        fetchFn: fetchFakeHtml,
        putObject: async (item) => {
          uploads.push(item);
        },
      }),
    ).toBeNull();

    expect(
      await rehostLegacyAvatar("https://cdn.example.org/bad.png", "lume_sql", "2", {
        fetchFn: fetchFakeHtml,
        putObject: async (item) => {
          uploads.push(item);
        },
      }),
    ).toBeNull();

    expect(uploads).toHaveLength(0);
  });
});

describe("executeLegacyLumeImport & executeSumAppImport", () => {
  test("executes idempotent upserts inside a transaction and returns counts", async () => {
    const { db, queries } = createRecordingDb([
      [], // lookup archive by email
      [{ id: "arch-1", claimedByUserId: null }], // insert/upsert user_archive
      [{ id: "cat-1" }], // insert/upsert category
      [{ id: "thread-1" }], // insert/upsert thread
      [{ id: "post-1" }], // insert/upsert post
      [], // event
      [], // resource
    ]);

    const report = await executeLegacyLumeImport(db, {
      legacySource: "lume_sql",
      members: [
        {
          legacySource: "lume_sql",
          legacyId: "m1",
          email: "ada@example.org",
          firstName: "Ada",
          lastName: "Lovelace",
          displayName: "Ada Lovelace",
          legacyAvatarUrl: null,
          bio: "Mathematician",
          location: "London",
          countryCode: "GB",
          legacyJoinedAt: new Date("2022-01-01T00:00:00Z"),
          legacyExpiresAt: null,
        },
      ],
      categories: [
        {
          legacySource: "lume_sql",
          legacyId: "c1",
          slug: "member-introductions",
          name: "Member Introductions",
          description: "",
          isIntroductions: true,
          sortOrder: 0,
          legacyCreatedAt: null,
        },
      ],
      threads: [
        {
          legacySource: "lume_sql",
          legacyId: "t1",
          categoryLegacyId: "c1",
          title: "Hello",
          slug: "hello",
          authorLegacyId: "m1",
          isPinned: false,
          isLocked: false,
          legacyCreatedAt: new Date("2022-02-01T00:00:00Z"),
          legacyUpdatedAt: null,
        },
      ],
      posts: [
        {
          legacySource: "lume_sql",
          legacyId: "p1",
          threadLegacyId: "t1",
          parentPostLegacyId: null,
          authorLegacyId: "m1",
          bodyMarkdown: "Glad to be here.",
          rawHtml: null,
          legacyCreatedAt: new Date("2022-02-01T00:05:00Z"),
          legacyUpdatedAt: null,
        },
      ],
      events: [
        {
          legacySource: "lume_sql",
          legacyId: "e1",
          title: "Salon",
          summary: "",
          description: "",
          location: null,
          externalUrl: null,
          recordingUrl: null,
          hostLegacyId: "m1",
          startsAt: new Date("2023-03-01T17:00:00Z"),
          endsAt: null,
          timeZone: "UTC",
          visibility: "members",
        },
      ],
      resources: [
        {
          legacySource: "lume_sql",
          legacyId: "r1",
          title: "Guide",
          summary: "",
          bodyMarkdown: "",
          kind: "link",
          externalUrl: "https://lumenetwork.org",
          tags: ["kegan"],
          authorLegacyId: "m1",
          legacyPublishedAt: null,
          visibility: "members",
        },
      ],
      surveyAttributes: [],
      warnings: [],
    });

    expect(report).toEqual({
      membersUpserted: 1,
      avatarsLinked: 0,
      categoriesUpserted: 1,
      threadsUpserted: 1,
      postsUpserted: 1,
      eventsUpserted: 1,
      resourcesUpserted: 1,
      referrersLinked: 0,
      gatheringRegistrationsUpserted: 0,
    });
    expect(queries.some((q) => q.includes("on conflict (legacy_source, legacy_id) do update"))).toBe(true);
  });

  test("links referrers once every member has a row, then upserts Gathering registrations", async () => {
    const member = (legacyId: string, referrer: string | null) => ({
      legacySource: "lume_sql",
      legacyId,
      email: `${legacyId}@example.org`,
      firstName: "M",
      lastName: legacyId,
      displayName: `M ${legacyId}`,
      legacyAvatarUrl: null,
      bio: null,
      location: null,
      countryCode: null,
      legacyJoinedAt: null,
      legacyExpiresAt: null,
      membershipReferrerLegacyId: referrer,
    });
    const { db, queries } = createRecordingDb([
      [], // member 1: no row with this email
      [{ id: "arch-1", claimedByUserId: null }],
      [], // member 2: no row with this email
      [{ id: "arch-2", claimedByUserId: null }],
    ]);

    const report = await executeLegacyLumeImport(db, {
      legacySource: "lume_sql",
      members: [member("1", "2"), member("2", null)],
      categories: [],
      threads: [],
      posts: [],
      events: [],
      resources: [],
      surveyAttributes: [],
      gatheringRegistrations: [
        {
          legacySource: "lume_sql",
          legacyEntryId: "101",
          gatheringYear: 2019,
          gathering: "Gathering 2019",
          memberLegacyId: "1",
          firstName: "M",
          lastName: "1",
          ticket: "Gathering registration fee",
          paymentStatus: "Paid",
          registeredAt: new Date("2019-03-02T10:00:00Z"),
        },
      ],
      warnings: [],
    });

    expect(report.referrersLinked).toBe(1);
    expect(report.gatheringRegistrationsUpserted).toBe(1);
    const referrerUpdate = queries.findIndex((q) => q.includes("set membership_referrer_id"));
    const registrationInsert = queries.findIndex((q) => q.includes("insert into public.archived_gathering_registrations"));
    const lastMemberInsert = queries.map((q) => q.includes("insert into public.user_archive")).lastIndexOf(true);
    expect(referrerUpdate).toBeGreaterThan(lastMemberInsert);
    expect(registrationInsert).toBeGreaterThan(referrerUpdate);
  });

  test("links photos already stored in R2 without fetching anything", async () => {
    const { db, queries } = createRecordingDb([
      [], // media_objects insert
      [], // no row with this email
      [{ id: "arch-1", claimedByUserId: null }],
    ]);
    const stored = {
      r2Key: deterministicMediaKey("avatar", "lume_sql", "1", "jpg"),
      filename: "lume_sql-1.jpg",
      mimeType: "image/jpeg",
      byteSize: 1234,
    };

    const report = await executeLegacyLumeImport(
      db,
      {
        legacySource: "lume_sql",
        members: [
          {
            legacySource: "lume_sql",
            legacyId: "1",
            email: "1@example.org",
            firstName: "M",
            lastName: "1",
            displayName: "M 1",
            legacyAvatarUrl: "https://old.example.org/uploads/avatars/m1.jpg",
            bio: null,
            location: null,
            countryCode: null,
            legacyJoinedAt: null,
            legacyExpiresAt: null,
          },
        ],
        categories: [],
        threads: [],
        posts: [],
        events: [],
        resources: [],
        surveyAttributes: [],
        warnings: [],
      },
      {
        storedAvatars: new Map([["1", stored]]),
        avatarAdapter: {
          fetchFn: async () => {
            throw new Error("must not fetch a stored photo");
          },
          putObject: async () => {
            throw new Error("must not upload a stored photo");
          },
        },
      },
    );

    expect(report.avatarsLinked).toBe(1);
    expect(queries[0]).toContain("insert into public.media_objects");
    expect(queries.findIndex((q) => q.includes("insert into public.user_archive"))).toBeGreaterThan(0);
  });

  test("upserts SumApp members, attributes, and connections", async () => {
    const { db } = createRecordingDb([
      [{ id: "arch-1", claimedByUserId: "prof-1" }], // m1 already claimed
      [], // m2 email lookup
      [{ id: "arch-2", claimedByUserId: null }], // m2 archive upsert
      [], // attr upsert
      [], // connection upsert
    ]);

    const report = await executeSumAppImport(db, {
      members: [
        {
          legacySource: "sumapp",
          legacyId: "sa-1",
          email: "ada@example.org",
          firstName: "Ada",
          lastName: "Lovelace",
          displayName: "Ada Lovelace",
          legacyAvatarUrl: null,
          bio: null,
          location: null,
          countryCode: "GB",
          legacyJoinedAt: null,
          legacyExpiresAt: null,
        },
        {
          legacySource: "sumapp",
          legacyId: "sa-2",
          email: "grace@example.org",
          firstName: "Grace",
          lastName: "Hopper",
          displayName: "Grace Hopper",
          legacyAvatarUrl: null,
          bio: null,
          location: null,
          countryCode: "US",
          legacyJoinedAt: null,
          legacyExpiresAt: null,
        },
      ],
      surveyAttributes: [
        {
          memberLegacySource: "sumapp",
          memberLegacyId: "sa-1",
          legacySource: "sumapp",
          questionKey: "lineages",
          questionLabel: "Lineages",
          answerValues: ["Kegan"],
          rawText: "Kegan",
        },
      ],
      edges: [
        {
          legacySource: "sumapp",
          legacyId: "sumapp:sa-1->sa-2",
          sourceMemberLegacyId: "sa-1",
          targetMemberLegacyId: "sa-2",
          strength: 3,
          reason: "Cohort peers",
        },
      ],
      warnings: [],
    });

    expect(report).toEqual({
      membersUpserted: 2,
      attributesUpserted: 1,
      edgesUpserted: 1,
    });
  });

  test("transferArchiveOwnership updates connections and legacy content tables cleanly", async () => {
    const { db, queries } = createRecordingDb();
    await transferArchiveOwnership(db, "arch-1", "prof-1");

    expect(queries.length).toBe(13);
    expect(queries[0]).toContain("delete from public.connections");
    expect(queries.some((q) => q.includes("update public.legacy_forum_threads"))).toBe(true);
    expect(queries.some((q) => q.includes("update public.legacy_forum_posts"))).toBe(true);
    expect(queries.some((q) => q.includes("update public.legacy_events"))).toBe(true);
    expect(queries.some((q) => q.includes("update public.legacy_resources"))).toBe(true);
    expect(queries.some((q) => q.includes("update public.legacy_survey_attributes"))).toBe(true);
    expect(queries.some((q) => q.includes("update public.media_objects m"))).toBe(true);
  });
});
