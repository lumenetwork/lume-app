import { useState } from "react";
import { Form } from "react-router";

import {
  OTHER_OPTION_SENTINEL,
  type SurveyAnswerValue,
  type SurveyQuestionItem,
} from "~/lib/survey";

/**
 * Renders the member Adult-Development Survey fields inside a parent `<Form>`, plus an inline
 * Admin Question Builder (`editSurveyMode`) for reordering, editing labels/options, and adding questions.
 */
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

        return (
          <div key={question.id} className="space-y-2 border-t border-border-subtle pt-5 first:border-0 first:pt-0">
            <label className="block text-subhead">
              {question.label}
              {question.required && <span className="ml-1 text-ink-muted">*</span>}
            </label>
            {question.helpText && <p className="text-xs text-ink-muted">{question.helpText}</p>}

            {question.kind === "short_text" && (
              <input
                type="text"
                name={`survey:${question.id}`}
                maxLength={280}
                required={question.required}
                placeholder={question.placeholder}
                defaultValue={current.textValue}
                className="field"
              />
            )}

            {question.kind === "long_text" && (
              <textarea
                name={`survey:${question.id}`}
                maxLength={4000}
                required={question.required}
                placeholder={question.placeholder}
                defaultValue={current.textValue}
                className="field h-24"
              />
            )}

            {(question.kind === "multi_select" || question.kind === "single_select") && (
              <SelectQuestionOptions
                question={question}
                options={activeOptions}
                selectedSet={selectedSet}
                initialOtherText={current.otherText}
              />
            )}

            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SelectQuestionOptions({
  question,
  options,
  selectedSet,
  initialOtherText,
}: {
  question: SurveyQuestionItem;
  options: SurveyQuestionItem["options"];
  selectedSet: Set<string>;
  initialOtherText: string;
}) {
  const [otherSelected, setOtherSelected] = useState(Boolean(initialOtherText));
  const inputType = question.kind === "single_select" ? "radio" : "checkbox";

  return (
    <div className="space-y-2 pt-1">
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
          maxLength={240}
          defaultValue={initialOtherText}
          placeholder="Describe your other practice, lineage, or interest…"
          className="field text-sm"
        />
      )}
    </div>
  );
}

/** Inline Admin Question Builder rendered on `/settings/profile?editSurvey=1`. */
export function AdminSurveyBuilderPanel({
  questions,
  statusMessage,
  errorMessage,
}: {
  questions: SurveyQuestionItem[];
  statusMessage?: string | null;
  errorMessage?: string | null;
}) {
  return (
    <section className="space-y-6 border-2 border-accent/40 bg-surface-alt p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-heading-2">Admin Survey Builder</h2>
          <p className="text-sm text-ink-muted">
            Edit question wording, hide retired questions/options, reorder questions, or rename an
            option while automatically updating stored member answers.
          </p>
        </div>
      </div>

      {statusMessage && (
        <p role="status" className="bg-surface-alt px-4 py-2 text-sm text-ink">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="form-error">
          {errorMessage}
        </p>
      )}

      <div className="space-y-5">
        {questions.map((question, idx) => (
          <div
            key={question.id}
            className="space-y-4 border border-border-subtle bg-surface p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-subhead">
                {question.kind.replace("_", " ")} · key: <code>{question.questionKey}</code>
                {question.hidden ? " · (Hidden)" : ""}
              </span>
              <div className="flex items-center gap-2">
                {idx > 0 && (
                  <Form method="post">
                    <input type="hidden" name="intent" value="admin_survey" />
                    <input type="hidden" name="surveyAction" value="move_question" />
                    <input type="hidden" name="questionId" value={question.id} />
                    <input type="hidden" name="direction" value="up" />
                    <button
                      type="submit"
                      className="btn btn-secondary btn-sm"
                    >
                      Move up
                    </button>
                  </Form>
                )}
                {idx < questions.length - 1 && (
                  <Form method="post">
                    <input type="hidden" name="intent" value="admin_survey" />
                    <input type="hidden" name="surveyAction" value="move_question" />
                    <input type="hidden" name="questionId" value={question.id} />
                    <input type="hidden" name="direction" value="down" />
                    <button
                      type="submit"
                      className="btn btn-secondary btn-sm"
                    >
                      Move down
                    </button>
                  </Form>
                )}
              </div>
            </div>

            <Form method="post" className="space-y-3">
              <input type="hidden" name="intent" value="admin_survey" />
              <input type="hidden" name="surveyAction" value="update_question" />
              <input type="hidden" name="questionId" value={question.id} />

              <div className="grid gap-3 md:grid-cols-2">
                <label className="block text-sm font-medium text-ink">
                  Label
                  <input
                    type="text"
                    name="label"
                    required
                    defaultValue={question.label}
                    className="field mt-1"
                  />
                </label>
                <label className="block text-sm font-medium text-ink">
                  Help text
                  <input
                    type="text"
                    name="helpText"
                    defaultValue={question.helpText}
                    className="field mt-1"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs text-ink">
                {(question.kind === "single_select" || question.kind === "multi_select") && (
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      name="allowOther"
                      defaultChecked={question.allowOther}
                    />
                    <span>Allow “Other” free-text field</span>
                  </label>
                )}
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" name="required" defaultChecked={question.required} />
                  <span>Required</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" name="hidden" defaultChecked={question.hidden} />
                  <span>Hide question</span>
                </label>
                <button
                  type="submit"
                  className="btn btn-sm"
                >
                  Save question
                </button>
              </div>
            </Form>

            {(question.kind === "single_select" || question.kind === "multi_select") && (
              <div className="space-y-2 border-t border-border-subtle pt-3">
                <p className="text-sm font-bold text-ink">Options</p>
                <div className="space-y-2">
                  {question.options.map((opt) => (
                    <div key={opt.id} className="flex flex-wrap items-center gap-2">
                      <Form method="post" className="flex flex-1 items-center gap-2">
                        <input type="hidden" name="intent" value="admin_survey" />
                        <input type="hidden" name="surveyAction" value="rename_option" />
                        <input type="hidden" name="optionId" value={opt.id} />
                        <input
                          type="text"
                          name="label"
                          defaultValue={opt.label}
                          maxLength={100}
                          className="field flex-1 text-sm"
                        />
                        <button
                          type="submit"
                          className="cursor-pointer border border-border-control px-2.5 py-1.5 text-xs hover:border-accent"
                        >
                          Rename
                        </button>
                      </Form>
                      <Form method="post">
                        <input type="hidden" name="intent" value="admin_survey" />
                        <input type="hidden" name="surveyAction" value="toggle_option_hidden" />
                        <input type="hidden" name="optionId" value={opt.id} />
                        <input type="hidden" name="hidden" value={opt.hidden ? "0" : "1"} />
                        <button
                          type="submit"
                          className="cursor-pointer border border-border-control px-2.5 py-1.5 text-xs text-ink-muted hover:border-accent"
                        >
                          {opt.hidden ? "Restore" : "Hide"}
                        </button>
                      </Form>
                    </div>
                  ))}
                </div>

                <Form method="post" className="flex items-center gap-2 pt-2">
                  <input type="hidden" name="intent" value="admin_survey" />
                  <input type="hidden" name="surveyAction" value="add_option" />
                  <input type="hidden" name="questionId" value={question.id} />
                  <input
                    type="text"
                    name="label"
                    placeholder="New option label…"
                    maxLength={100}
                    required
                    className="field flex-1 text-sm"
                  />
                  <button
                    type="submit"
                    className="cursor-pointer border border-accent px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent hover:text-white"
                  >
                    + Add option
                  </button>
                </Form>
              </div>
            )}
          </div>
        ))}
      </div>

      <Form method="post" className="space-y-3 border border-dashed border-accent/40 bg-surface p-4">
        <h3 className="text-subhead">Add new survey question</h3>
        <input type="hidden" name="intent" value="admin_survey" />
        <input type="hidden" name="surveyAction" value="add_question" />
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-sm font-medium text-ink">
            Question label *
            <input type="text" name="label" required maxLength={160} className="field mt-1" />
          </label>
          <label className="block text-sm font-medium text-ink">
            Question type
            <select name="kind" defaultValue="multi_select" className="field mt-1 py-1.5 text-sm">
              <option value="multi_select">Multi-select checkboxes</option>
              <option value="single_select">Single-select radio</option>
              <option value="short_text">Short text</option>
              <option value="long_text">Long text</option>
            </select>
          </label>
        </div>
        <label className="block text-sm font-medium text-ink">
          Helper text
          <input type="text" name="helpText" maxLength={300} className="field mt-1" />
        </label>
        <div className="flex flex-wrap items-center gap-5 text-xs text-ink">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="allowOther" defaultChecked />
            <span>Allow “Other” field (for choice questions)</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="required" />
            <span>Required</span>
          </label>
          <button type="submit" className="btn">
            Add question
          </button>
        </div>
      </Form>
    </section>
  );
}
