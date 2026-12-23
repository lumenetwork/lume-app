import type { Db } from "~/lib/db.server";
import { groupBy } from "~/lib/group-by";
import {
  type AdminSurveyMutation,
  slugifyQuestionKey,
  type SurveyAnswerValue,
  type SurveyOptionItem,
  type SurveyQuestionItem,
} from "~/lib/survey";

export async function listSurveyQuestions(
  sql: Db,
  { includeHidden = false }: { includeHidden?: boolean } = {},
): Promise<SurveyQuestionItem[]> {
  const shown = includeHidden ? sql`true` : sql`not hidden`;
  const questions = await sql<Omit<SurveyQuestionItem, "options">[]>`
    select id,
           question_key as "questionKey",
           kind,
           label,
           help_text as "helpText",
           placeholder,
           allow_other as "allowOther",
           required,
           hidden,
           is_built_in as "isBuiltIn",
           sort_order as "sortOrder"
    from public.survey_questions
    where ${shown}
    order by sort_order, created_at
  `;
  const options = await sql<SurveyOptionItem[]>`
    select id, question_id as "questionId", label, sort_order as "sortOrder", hidden
    from public.survey_options
    where ${shown}
    order by sort_order, created_at
  `;
  const byQuestion = groupBy(options, (option) => option.questionId);
  return questions.map((question) => ({ ...question, options: byQuestion.get(question.id) ?? [] }));
}

export async function getProfileSurveyAnswers(
  sql: Db,
  profileId: string,
): Promise<Record<string, SurveyAnswerValue>> {
  const rows = await sql<(SurveyAnswerValue & { questionId: string })[]>`
    select question_id as "questionId",
           selected_values as "selectedValues",
           text_value as "textValue",
           other_text as "otherText"
    from public.profile_answers
    where profile_id = ${profileId}
  `;

  return Object.fromEntries(rows.map(({ questionId, ...answer }) => [questionId, answer]));
}

export async function saveProfileSurveyAnswers(
  tx: Db,
  profileId: string,
  questions: SurveyQuestionItem[],
  answers: Record<string, SurveyAnswerValue>,
): Promise<void> {
  for (const question of questions) {
    if (question.hidden) continue;
    const answer = answers[question.id];
    if (!answer) continue;

    await tx`
      insert into public.profile_answers (
        profile_id, question_id, selected_values, text_value, other_text, updated_at
      )
      values (
        ${profileId},
        ${question.id},
        ${answer.selectedValues}::text[],
        ${answer.textValue},
        ${answer.otherText},
        now()
      )
      on conflict (profile_id, question_id) do update
      set selected_values = excluded.selected_values,
          text_value = excluded.text_value,
          other_text = excluded.other_text,
          updated_at = now()
    `;
  }
}

export type AdminSurveyMutationResult =
  | { ok: true; message: string }
  | { ok: false; status: number; error: string };

const done = (message: string): AdminSurveyMutationResult => ({ ok: true, message });
const refuse = (status: number, error: string): AdminSurveyMutationResult => ({ ok: false, status, error });

/** A change of one kind, such as `add_question`. */
type Change<Action extends AdminSurveyMutation["action"]> = Extract<AdminSurveyMutation, { action: Action }>;

/** Makes one change to the survey for an Admin. */
export async function applyAdminSurveyMutation(
  sql: Db,
  isAdmin: boolean,
  mutation: AdminSurveyMutation,
): Promise<AdminSurveyMutationResult> {
  if (!isAdmin) return refuse(403, "Only Admins can edit survey questions.");
  return sql.begin<AdminSurveyMutationResult>((tx) => {
    switch (mutation.action) {
      case "add_question":
        return addQuestion(tx, mutation);
      case "update_question":
        return updateQuestion(tx, mutation);
      case "move_question":
        return moveQuestion(tx, mutation);
      case "add_option":
        return addOption(tx, mutation);
      case "rename_option":
        return renameOption(tx, mutation);
      case "toggle_option_hidden":
        return setOptionHidden(tx, mutation);
    }
  });
}

// Questions are numbered 10, 20, 30… in order, which moving one relies on.

async function addQuestion(tx: Db, question: Change<"add_question">) {
  const key = `${slugifyQuestionKey(question.label)}_${crypto.randomUUID().slice(0, 6)}`;
  await tx`
    insert into public.survey_questions (
      question_key, kind, label, help_text, placeholder, allow_other, required, sort_order
    )
    select ${key}, ${question.kind}, ${question.label}, ${question.helpText}, ${question.placeholder},
           ${question.allowOther}, ${question.required}, coalesce(max(sort_order), 0) + 10
    from public.survey_questions
  `;
  return done(`Added survey question "${question.label}".`);
}

async function updateQuestion(tx: Db, question: Change<"update_question">) {
  const updated = await tx`
    update public.survey_questions
    set label = ${question.label},
        help_text = ${question.helpText},
        placeholder = ${question.placeholder},
        allow_other = ${question.allowOther},
        required = ${question.required},
        hidden = ${question.hidden},
        updated_at = now()
    where id = ${question.questionId}
    returning 1
  `;
  return updated.length > 0 ? done(`Updated "${question.label}".`) : refuse(404, "Survey question not found.");
}

/** Swaps a question with its neighbour, or leaves it when it's already at that end. */
async function moveQuestion(tx: Db, { questionId, direction }: Change<"move_question">) {
  const ordered = await tx<{ id: string }[]>`
    select id from public.survey_questions order by sort_order, created_at for update
  `;
  const from = ordered.findIndex((question) => question.id === questionId);
  if (from === -1) return refuse(404, "Survey question not found.");
  const to = direction === "up" ? from - 1 : from + 1;
  const neighbour = ordered[to];
  if (neighbour) {
    const place = (id: string, index: number) => tx`
      update public.survey_questions set sort_order = ${(index + 1) * 10}, updated_at = now() where id = ${id}
    `;
    await place(questionId, to);
    await place(neighbour.id, from);
  }
  return done("Question order updated.");
}

/** Adds an option, or restores the hidden one that already has its label. */
async function addOption(tx: Db, { questionId, label }: Change<"add_option">) {
  await tx`
    insert into public.survey_options (question_id, label, sort_order)
    select ${questionId}, ${label}, coalesce(max(sort_order), 0) + 10
    from public.survey_options
    where question_id = ${questionId}
    on conflict (question_id, lower(label)) do update set hidden = false
  `;
  return done(`Added option "${label}".`);
}

async function setOptionHidden(tx: Db, { optionId, hidden }: Change<"toggle_option_hidden">) {
  const updated = await tx`update public.survey_options set hidden = ${hidden} where id = ${optionId} returning 1`;
  if (updated.length === 0) return refuse(404, "Survey option not found.");
  return done(hidden ? "Option hidden from new responses." : "Option restored.");
}

/** Renames an option, and in the answers of the members who chose it. */
async function renameOption(tx: Db, { optionId, label }: Change<"rename_option">) {
  const [option] = await tx<{ questionId: string; label: string }[]>`
    select question_id as "questionId", label from public.survey_options where id = ${optionId} for update
  `;
  if (!option) return refuse(404, "Survey option not found.");
  if (option.label === label) return done("Option label unchanged.");

  const taken = await tx`
    select 1 from public.survey_options
    where question_id = ${option.questionId} and lower(label) = lower(${label}) and id <> ${optionId}
  `;
  if (taken.length > 0) return refuse(409, `An option named "${label}" already exists on this question.`);

  await tx`update public.survey_options set label = ${label} where id = ${optionId}`;
  await tx`
    update public.profile_answers
    set selected_values = array_replace(selected_values, ${option.label}, ${label}), updated_at = now()
    where question_id = ${option.questionId} and ${option.label} = any(selected_values)
  `;
  return done(`Renamed option to "${label}".`);
}
