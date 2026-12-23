import { describe, expect, test } from "vitest";

import {
  OTHER_OPTION_SENTINEL,
  parseAdminSurveyMutation,
  parseSurveyAnswersFromFormData,
  remapRenamedOptionInValues,
  type SurveyQuestionItem,
} from "./survey";

const SAMPLE_QUESTIONS: SurveyQuestionItem[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    questionKey: "lineages",
    kind: "multi_select",
    label: "Theoretical Lineages",
    helpText: "",
    placeholder: "",
    allowOther: true,
    required: true,
    hidden: false,
    isBuiltIn: true,
    sortOrder: 10,
    options: [
      { id: "o1", questionId: "11111111-1111-4111-8111-111111111111", label: "Integral", sortOrder: 1, hidden: false },
      { id: "o2", questionId: "11111111-1111-4111-8111-111111111111", label: "Sociocracy", sortOrder: 2, hidden: false },
      { id: "o3", questionId: "11111111-1111-4111-8111-111111111111", label: "Retired", sortOrder: 3, hidden: true },
    ],
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    questionKey: "edge",
    kind: "long_text",
    label: "Growing Edge",
    helpText: "",
    placeholder: "",
    allowOther: false,
    required: false,
    hidden: false,
    isBuiltIn: true,
    sortOrder: 20,
    options: [],
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    questionKey: "hidden_q",
    kind: "short_text",
    label: "Hidden question",
    helpText: "",
    placeholder: "",
    allowOther: false,
    required: true,
    hidden: true,
    isBuiltIn: false,
    sortOrder: 30,
    options: [],
  },
];

describe("parseSurveyAnswersFromFormData", () => {
  test("parses multi-select options, conditional Other text, ignores hidden options/questions", () => {
    const form = new FormData();
    form.append(`survey:${SAMPLE_QUESTIONS[0]!.id}`, "integral");
    form.append(`survey:${SAMPLE_QUESTIONS[0]!.id}`, "Retired");
    form.append(`survey:${SAMPLE_QUESTIONS[0]!.id}`, OTHER_OPTION_SENTINEL);
    form.set(`survey_other:${SAMPLE_QUESTIONS[0]!.id}`, "Systems psychodynamics");
    form.set(`survey:${SAMPLE_QUESTIONS[1]!.id}`, "Integrating somatic inquiry");

    const res = parseSurveyAnswersFromFormData(SAMPLE_QUESTIONS, form);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.answers[SAMPLE_QUESTIONS[0]!.id]).toEqual({
      selectedValues: ["Integral"],
      textValue: "",
      otherText: "Systems psychodynamics",
    });
    expect(res.answers[SAMPLE_QUESTIONS[1]!.id]).toEqual({
      selectedValues: [],
      textValue: "Integrating somatic inquiry",
      otherText: "",
    });
    expect(res.answers[SAMPLE_QUESTIONS[2]!.id]).toBeUndefined();
  });

  test("counts line breaks as the page does, so a long answer at the limit saves", () => {
    const answer = "a\n".repeat(1999) + "zz";
    const [, growingEdge] = SAMPLE_QUESTIONS;
    const form = new FormData();
    form.set(`survey:${growingEdge!.id}`, answer.replaceAll("\n", "\r\n"));
    expect(parseSurveyAnswersFromFormData([growingEdge!], form)).toMatchObject({
      ok: true,
      answers: { [growingEdge!.id]: { textValue: answer } },
    });
  });

  test("rejects missing required visible question answers", () => {
    const res = parseSurveyAnswersFromFormData(SAMPLE_QUESTIONS, new FormData());
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors[SAMPLE_QUESTIONS[0]!.id]).toContain("Theoretical Lineages");
  });
});

describe("remapRenamedOptionInValues", () => {
  test("renames matching option labels while preserving order and deduplicating", () => {
    expect(
      remapRenamedOptionInValues(["Sociocracy", "Kegan", "Constructive-Developmental"], "kegan", "Constructive-Developmental"),
    ).toEqual(["Sociocracy", "Constructive-Developmental"]);
  });
});

describe("parseAdminSurveyMutation", () => {
  test("parses admin question and option mutations", () => {
    const form = new FormData();
    form.set("surveyAction", "rename_option");
    form.set("optionId", "11111111-1111-4111-8111-111111111111");
    form.set("label", "Updated Label");
    const parsed = parseAdminSurveyMutation(form);
    expect(parsed).toEqual({
      ok: true,
      mutation: {
        action: "rename_option",
        optionId: "11111111-1111-4111-8111-111111111111",
        label: "Updated Label",
      },
    });
  });
});
