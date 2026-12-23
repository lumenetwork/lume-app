import { useState } from "react";
import { Form } from "react-router";

import type { ControlProps } from "~/components/form-fields";
import { FieldError } from "~/components/messages";
import {
  hasOptions,
  LONG_ANSWER_MAX,
  OTHER_ANSWER_MAX,
  OTHER_OPTION_SENTINEL,
  SHORT_ANSWER_MAX,
  type SurveyAnswerValue,
  type SurveyQuestionItem,
} from "~/lib/survey";

/** The survey's questions as fields inside a parent `<Form>`, filled in with the member's answers. */
export function SurveyFormFields({
  questions,
  answers,
  errors,
}: {
  questions: SurveyQuestionItem[];
  answers: Record<string, SurveyAnswerValue>;
  errors?: Record<string, string>;
}) {
  const visibleQuestions = questions.filter((q) => !q.hidden);

  return (
    <div className="space-y-6">
      {visibleQuestions.map((question) => {
        const current = answers[question.id] ?? {
          selectedValues: [],
          textValue: "",
          otherText: "",
        };
        const selectedSet = new Set(current.selectedValues);
        const error = errors?.[question.id];
        const activeOptions = question.options.filter((o) => !o.hidden);
        const labelId = `survey-${question.id}-label`;
        const errorId = `survey-${question.id}-error`;
        const control: ControlProps = {
          id: `survey-${question.id}`,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": error && errorId,
        };
        const label = (
          <>
            {question.label}
            {question.required && <span className="ml-1 text-ink-muted">*</span>}
          </>
        );

        return (
          <div key={question.id} className="space-y-2 border-t border-border-subtle pt-5 first:border-0 first:pt-0">
            {hasOptions(question) ? (
              <p id={labelId} className="text-subhead">
                {label}
              </p>
            ) : (
              <label htmlFor={control.id} className="block text-subhead">
                {label}
              </label>
            )}
            {question.helpText && <p className="text-xs text-ink-muted">{question.helpText}</p>}

            {question.kind === "short_text" && (
              <input
                {...control}
                type="text"
                name={`survey:${question.id}`}
                maxLength={SHORT_ANSWER_MAX}
                required={question.required}
                placeholder={question.placeholder}
                defaultValue={current.textValue}
                className="field"
              />
            )}

            {question.kind === "long_text" && (
              <textarea
                {...control}
                name={`survey:${question.id}`}
                maxLength={LONG_ANSWER_MAX}
                required={question.required}
                placeholder={question.placeholder}
                defaultValue={current.textValue}
                className="field h-24"
              />
            )}

            {hasOptions(question) && (
              <SelectQuestionOptions
                question={question}
                labelId={labelId}
                errorId={error && errorId}
                options={activeOptions}
                selectedSet={selectedSet}
                initialOtherText={current.otherText}
              />
            )}

            <FieldError id={errorId}>{error}</FieldError>
          </div>
        );
      })}
    </div>
  );
}

function SelectQuestionOptions({
  question,
  labelId,
  errorId,
  options,
  selectedSet,
  initialOtherText,
}: {
  question: SurveyQuestionItem;
  labelId: string;
  /** The message saying what's wrong with the answer, when there is one. */
  errorId?: string;
  options: SurveyQuestionItem["options"];
  selectedSet: Set<string>;
  initialOtherText: string;
}) {
  const [otherSelected, setOtherSelected] = useState(Boolean(initialOtherText));
  const inputType = question.kind === "single_select" ? "radio" : "checkbox";

  return (
    <div role="group" aria-labelledby={labelId} aria-describedby={errorId} className="space-y-2 pt-1">
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((opt) => (
          <label key={opt.id} className="flex items-start gap-2 text-sm text-ink">
            <input
              type={inputType}
              name={`survey:${question.id}`}
              value={opt.label}
              defaultChecked={selectedSet.has(opt.label)}
              onChange={() => {
                if (question.kind === "single_select") setOtherSelected(false);
              }}
              className="mt-1"
            />
            <span>{opt.label}</span>
          </label>
        ))}

        {question.allowOther && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input
              type={inputType}
              name={`survey:${question.id}`}
              value={OTHER_OPTION_SENTINEL}
              defaultChecked={Boolean(initialOtherText)}
              onChange={(e) => setOtherSelected(e.target.checked)}
              className="mt-1"
            />
            <span>Other — describe below</span>
          </label>
        )}
      </div>

      {question.allowOther && otherSelected && (
        <input
          type="text"
          name={`survey_other:${question.id}`}
          maxLength={OTHER_ANSWER_MAX}
          defaultValue={initialOtherText}
          placeholder="Describe your other practice, lineage, or interest…"
          className="field text-sm"
        />
      )}
    </div>
  );
}
