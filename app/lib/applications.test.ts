import { describe, expect, test } from "vitest";

import { approvalEmail, parseReviewForm, REVIEW_NOTE_MAX } from "./applications";

const ID = "5b1f2d3e-8c4a-4f6b-9d2e-1a3b5c7d9e0f";

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

describe("parseReviewForm", () => {
  test("maps the buttons to decisions and drops an empty note", () => {
    expect(parseReviewForm(form({ applicationId: ID, decision: "approve", note: "  " }))).toEqual({
      ok: true,
      value: { applicationId: ID, decision: "approved", note: null },
    });
    expect(parseReviewForm(form({ applicationId: ID, decision: "decline", note: " spam " }))).toEqual({
      ok: true,
      value: { applicationId: ID, decision: "declined", note: "spam" },
    });
  });

  test("rejects a missing decision, a bad id and an overlong note", () => {
    expect(parseReviewForm(form({ applicationId: ID }))).toMatchObject({ ok: false });
    expect(parseReviewForm(form({ applicationId: "nope", decision: "approve" }))).toMatchObject({ ok: false });
    expect(
      parseReviewForm(form({ applicationId: ID, decision: "approve", note: "x".repeat(REVIEW_NOTE_MAX + 1) })),
    ).toMatchObject({ ok: false });
  });
});

describe("approvalEmail", () => {
  test("greets by first name and links to sign in", () => {
    const { textBody } = approvalEmail({ firstName: "Ada" }, "https://lumenetwork.org/sign-in");
    expect(textBody).toMatch(/^Hi Ada,/);
    expect(textBody).toContain("https://lumenetwork.org/sign-in");
  });

  test("falls back to a plain greeting without a first name", () => {
    expect(approvalEmail({ firstName: "" }, "x").textBody).toMatch(/^Hi,/);
  });
});
