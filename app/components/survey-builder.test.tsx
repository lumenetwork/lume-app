import { describe, expect, test } from "vitest";

import type { SurveyQuestionItem } from "~/lib/survey";
import { renderHtml } from "~/lib/test-render";
import { SurveyBuilder } from "./survey-builder";

const question = (id: string, changes: Partial<SurveyQuestionItem> = {}): SurveyQuestionItem => ({
  id,
  questionKey: id,
  kind: "multi_select",
  label: `Question ${id}`,
  helpText: "",
  placeholder: "",
  allowOther: false,
  required: false,
  hidden: false,
  isBuiltIn: false,
  sortOrder: 0,
  options: [],
  ...changes,
});

/** The `surveyAction` each form posts, in page order. */
const actionsIn = (html: string) => [...html.matchAll(/name="surveyAction" value="(\w+)"/g)].map((m) => m[1]);

describe("SurveyBuilder", () => {
  test("offers each question its moves, edits and option changes", () => {
    const options = [{ id: "o1", questionId: "a", label: "This", sortOrder: 1, hidden: true }];
    const html = renderHtml(<SurveyBuilder questions={[question("a", { options }), question("b", { kind: "short_text" })]} />);
    expect(actionsIn(html)).toEqual([
      // The first question can only move down, and has options.
      "move_question",
      "update_question",
      "rename_option",
      "toggle_option_hidden",
      "add_option",
      // The last can only move up, and takes text.
      "move_question",
      "update_question",
      "add_question",
    ]);
    expect(html).toContain("Restore");
  });

  test("saving a question keeps the placeholder it isn't shown", () => {
    const html = renderHtml(<SurveyBuilder questions={[question("a", { placeholder: "e.g., Kegan" })]} />);
    expect(html).toContain('name="placeholder" value="e.g., Kegan"');
  });
});
