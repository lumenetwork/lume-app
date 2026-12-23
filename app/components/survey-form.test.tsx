import { expect, test } from "vitest";

import { renderHtml } from "~/lib/test-render";
import type { SurveyQuestionItem } from "~/lib/survey";
import { SurveyFormFields } from "./survey-form";

const question = (id: string, changes: Partial<SurveyQuestionItem>) =>
  ({ id, label: `Question ${id}`, helpText: "", placeholder: "", required: false, hidden: false, allowOther: false, options: [], ...changes }) as unknown as SurveyQuestionItem;

test("each question names its answer's field, or its group of choices", () => {
  const html = renderHtml(
    <SurveyFormFields
      questions={[
        question("a", { kind: "short_text" }),
        question("b", { kind: "long_text" }),
        question("c", { kind: "multi_select", options: [{ id: "c1", label: "Kegan", hidden: false }] as SurveyQuestionItem["options"] }),
      ]}
      answers={{}}
      errors={{ c: "Choose one." }}
    />,
  );
  for (const id of ["a", "b"]) {
    const [, fieldId] = new RegExp(`<label for="([^"]+)"[^>]*>Question ${id}`).exec(html) ?? [];
    expect(html).toMatch(new RegExp(`<(input|textarea)[^>]* id="${fieldId}"`));
  }
  const [, labelId] = /<p id="([^"]+)"[^>]*>Question c/.exec(html) ?? [];
  const [, errorId] = /<span id="([^"]+)"[^>]*>Choose one\./.exec(html) ?? [];
  expect(html).toContain(`role="group" aria-labelledby="${labelId}" aria-describedby="${errorId}"`);
});
