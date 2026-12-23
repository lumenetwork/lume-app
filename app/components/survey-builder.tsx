import { Form } from "react-router";

import { SelectField, TextField } from "~/components/form-fields";
import { FormError, StatusMessage } from "~/components/messages";
import { hasOptions, type AdminSurveyMutation, type SurveyOptionItem, type SurveyQuestionItem } from "~/lib/survey";

const smallButton = "cursor-pointer border border-border-control px-2.5 py-1.5 text-xs hover:border-accent";

/** A form that makes one change to the survey (`parseAdminSurveyMutation`), with what it's changing in `fields`. */
function ChangeForm({
  action,
  fields = {},
  className,
  children,
}: {
  action: AdminSurveyMutation["action"];
  fields?: Record<string, string>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Form method="post" className={className}>
      <input type="hidden" name="intent" value="admin_survey" />
      <input type="hidden" name="surveyAction" value={action} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
    </Form>
  );
}

function CheckboxField({ label, ...input }: { label: string } & React.ComponentProps<"input">) {
  return (
    <label className="flex items-center gap-1.5">
      <input type="checkbox" {...input} />
      <span>{label}</span>
    </label>
  );
}

function OptionEditor({ option }: { option: SurveyOptionItem }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ChangeForm action="rename_option" fields={{ optionId: option.id }} className="flex flex-1 items-center gap-2">
        <input type="text" name="label" defaultValue={option.label} maxLength={100} className="field flex-1 text-sm" />
        <button type="submit" className={smallButton}>
          Rename
        </button>
      </ChangeForm>
      <ChangeForm action="toggle_option_hidden" fields={{ optionId: option.id, hidden: option.hidden ? "0" : "1" }}>
        <button type="submit" className={`${smallButton} text-ink-muted`}>
          {option.hidden ? "Restore" : "Hide"}
        </button>
      </ChangeForm>
    </div>
  );
}

function QuestionEditor({ question, first, last }: { question: SurveyQuestionItem; first: boolean; last: boolean }) {
  const questionId = question.id;
  return (
    <div className="space-y-4 border border-border-subtle bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-subhead">
          {question.kind.replace("_", " ")} · key: <code>{question.questionKey}</code>
          {question.hidden ? " · (Hidden)" : ""}
        </span>
        <div className="flex items-center gap-2">
          {!first && (
            <ChangeForm action="move_question" fields={{ questionId, direction: "up" }}>
              <button type="submit" className="btn btn-secondary btn-sm">
                Move up
              </button>
            </ChangeForm>
          )}
          {!last && (
            <ChangeForm action="move_question" fields={{ questionId, direction: "down" }}>
              <button type="submit" className="btn btn-secondary btn-sm">
                Move down
              </button>
            </ChangeForm>
          )}
        </div>
      </div>

      <ChangeForm
        action="update_question"
        fields={{ questionId, placeholder: question.placeholder }}
        className="space-y-3"
      >
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Label" name="label" required defaultValue={question.label} />
          <TextField label="Help text" name="helpText" defaultValue={question.helpText} />
        </div>
        <div className="flex flex-wrap items-center gap-5 text-xs text-ink">
          {hasOptions(question) && (
            <CheckboxField label="Allow “Other” free-text field" name="allowOther" defaultChecked={question.allowOther} />
          )}
          <CheckboxField label="Required" name="required" defaultChecked={question.required} />
          <CheckboxField label="Hide question" name="hidden" defaultChecked={question.hidden} />
          <button type="submit" className="btn btn-sm">
            Save question
          </button>
        </div>
      </ChangeForm>

      {hasOptions(question) && (
        <div className="space-y-2 border-t border-border-subtle pt-3">
          <p className="text-sm font-bold text-ink">Options</p>
          <div className="space-y-2">
            {question.options.map((option) => (
              <OptionEditor key={option.id} option={option} />
            ))}
          </div>
          <ChangeForm action="add_option" fields={{ questionId }} className="flex items-center gap-2 pt-2">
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
          </ChangeForm>
        </div>
      )}
    </div>
  );
}

/** The Admins' question editor on `/settings/profile?editSurvey=1`. */
export function SurveyBuilder({
  questions,
  statusMessage,
  errorMessage,
}: {
  questions: SurveyQuestionItem[];
  statusMessage?: string;
  errorMessage?: string;
}) {
  return (
    <section className="space-y-6 border-2 border-accent/40 panel p-6">
      <div>
        <h2 className="text-heading-2">Admin Survey Builder</h2>
        <p className="text-sm text-ink-muted">
          Edit question wording, hide retired questions/options, reorder questions, or rename an
          option while automatically updating stored member answers.
        </p>
      </div>

      <StatusMessage className="panel px-4 py-2 text-sm text-ink">{statusMessage}</StatusMessage>
      <FormError>{errorMessage}</FormError>

      <div className="space-y-5">
        {questions.map((question, i) => (
          <QuestionEditor key={question.id} question={question} first={i === 0} last={i === questions.length - 1} />
        ))}
      </div>

      <ChangeForm action="add_question" className="space-y-3 border border-dashed border-accent/40 bg-surface p-4">
        <h3 className="text-subhead">Add new survey question</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Question label *" name="label" required maxLength={160} />
          <SelectField label="Question type" name="kind" defaultValue="multi_select" className="text-sm">
            <option value="multi_select">Multi-select checkboxes</option>
            <option value="single_select">Single-select radio</option>
            <option value="short_text">Short text</option>
            <option value="long_text">Long text</option>
          </SelectField>
        </div>
        <TextField label="Helper text" name="helpText" maxLength={300} />
        <div className="flex flex-wrap items-center gap-5 text-xs text-ink">
          <CheckboxField label="Allow “Other” field (for choice questions)" name="allowOther" defaultChecked />
          <CheckboxField label="Required" name="required" />
          <button type="submit" className="btn">
            Add question
          </button>
        </div>
      </ChangeForm>
    </section>
  );
}
