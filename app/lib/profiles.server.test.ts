import { describe, expect, test } from "vitest";

import { getMemberProfileView } from "./profiles.server";
import { applyAdminSurveyMutation } from "./survey.server";
import { createQueryStub } from "./test-query-stub";

describe("getMemberProfileView", () => {
  test("rejects malformed UUIDs cleanly without hitting Postgres", async () => {
    const { db, queries } = createQueryStub();
    expect(await getMemberProfileView(db, "not-a-uuid")).toBeNull();
    expect(queries).toHaveLength(0);
  });
});

describe("applyAdminSurveyMutation (PRO-4)", () => {
  test("refuses a member who isn't an Admin before touching the database", async () => {
    const { db, queries } = createQueryStub();
    const change = { action: "add_option", questionId: "11111111-1111-4111-8111-111111111111", label: "New" } as const;
    expect(await applyAdminSurveyMutation(db, false, change)).toMatchObject({ ok: false, status: 403 });
    expect(queries).toHaveLength(0);
  });
});
