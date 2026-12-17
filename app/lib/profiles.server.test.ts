import { describe, expect, test } from "vitest";

import type { Db } from "./db.server";
import { getMemberProfileView } from "./profiles.server";
import { applyAdminSurveyMutation } from "./survey.server";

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

describe("getMemberProfileView privacy boundary (PRO-1, PRO-5)", () => {
  test("never queries private_member_addresses, respects show_email, and filters empty survey sections", async () => {
    const profileId = "11111111-1111-4111-8111-111111111111";
    const { db, queries } = createQueryStub([
      [
        {
          id: profileId,
          firstName: "Ada",
          lastName: "Lovelace",
          displayName: "Ada Lovelace",
          avatarR2Key: null,
          shortBio: "Mathematician",
          introduction: "Exploring systems.",
          location: "London",
          countryCode: "GB",
          timeZone: "Europe/London",
          email: null,
          contactLinks: [{ kind: "website", label: "Site", url: "https://lumenetwork.org" }],
          showActivity: false,
          allowDirectMessages: true,
        },
      ],
      [], // affiliations
      [
        {
          questionId: "q1",
          questionKey: "lineages",
          kind: "multi_select",
          label: "Lineages",
          selectedValues: ["Integral"],
          otherText: "",
          textValue: "",
        },
        {
          questionId: "q2",
          questionKey: "growing_edge",
          kind: "long_text",
          label: "Growing Edge",
          selectedValues: [],
          otherText: "",
          textValue: "   ",
        },
      ],
    ]);

    const view = await getMemberProfileView(db, profileId);
    expect(view).not.toBeNull();
    expect(view?.email).toBeNull();
    expect(view?.surveySections).toHaveLength(1);
    expect(view?.surveySections[0]?.questionKey).toBe("lineages");
    expect(view?.activityItems).toEqual([]);
    expect(queries.some((q) => q.sql.includes("private_member_addresses"))).toBe(false);
    expect(queries.some((q) => q.sql.includes("case when p.show_email then p.email else null end"))).toBe(true);
  });

  test("rejects malformed UUIDs cleanly without hitting Postgres", async () => {
    const { db, queries } = createQueryStub();
    expect(await getMemberProfileView(db, "not-a-uuid")).toBeNull();
    expect(queries).toHaveLength(0);
  });
});

describe("applyAdminSurveyMutation (PRO-4)", () => {
  test("blocks non-admin survey edits and remaps renamed options across profile_answers", async () => {
    const { db: nonAdminDb, queries: nonAdminQueries } = createQueryStub();
    const denied = await applyAdminSurveyMutation(nonAdminDb, false, {
      action: "add_option",
      questionId: "11111111-1111-4111-8111-111111111111",
      label: "New Option",
    });
    expect(denied).toEqual({
      ok: false,
      status: 403,
      error: "Only Admins can edit survey questions.",
    });
    expect(nonAdminQueries).toHaveLength(0);

    const { db: adminDb, queries: adminQueries } = createQueryStub([
      [{ id: "opt-1", questionId: "q-1", label: "Kegan" }], // select option for update
      [], // collision check
      [], // update survey_options
      [{ profileId: "p-1", selectedValues: ["Sociocracy", "Kegan", "Constructive-Developmental / Kegan"] }], // affected profile_answers
      [], // update profile_answers
    ]);

    const renamed = await applyAdminSurveyMutation(adminDb, true, {
      action: "rename_option",
      optionId: "opt-1",
      label: "Constructive-Developmental / Kegan",
    });
    expect(renamed).toEqual({
      ok: true,
      message: 'Renamed option to "Constructive-Developmental / Kegan".',
    });
    const remapCall = adminQueries.find((q) => q.sql.includes("update public.profile_answers"));
    expect(remapCall?.values[0]).toEqual(["Sociocracy", "Constructive-Developmental / Kegan"]);
  });
});
