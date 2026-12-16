import type { Db } from "~/lib/db.server";
import {
  remapRenamedOptionInValues,
  slugifyQuestionKey,
  type AdminSurveyMutation,
  type SurveyAnswerValue,
  type SurveyOptionItem,
  type SurveyQuestionItem,
  type SurveyQuestionKind,
} from "~/lib/survey";

type QuestionRow = {
  id: string;
  questionKey: string;
  kind: SurveyQuestionKind;
  label: string;
  helpText: string;
  placeholder: string;
  allowOther: boolean;
  required: boolean;
  hidden: boolean;
  isBuiltIn: boolean;
  sortOrder: number;
};

type OptionRow = {
  id: string;
  questionId: string;
  label: string;
  sortOrder: number;
  hidden: boolean;
};

export async function listSurveyQuestions(
  sql: Db,
  options: { includeHidden?: boolean } = {},
): Promise<SurveyQuestionItem[]> {
  const includeHidden = Boolean(options.includeHidden);

  const questions = includeHidden
    ? await sql<QuestionRow[]>`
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
        order by sort_order asc, created_at asc
      `
    : await sql<QuestionRow[]>`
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
        where hidden = false
        order by sort_order asc, created_at asc
      `;

  if (questions.length === 0) return [];

  const optionRows = includeHidden
    ? await sql<OptionRow[]>`
        select id,
               question_id as "questionId",
               label,
               sort_order as "sortOrder",
               hidden
        from public.survey_options
        order by sort_order asc, created_at asc
      `
    : await sql<OptionRow[]>`
        select id,
               question_id as "questionId",
               label,
               sort_order as "sortOrder",
               hidden
        from public.survey_options
        where hidden = false
        order by sort_order asc, created_at asc
      `;

  const byQuestion = new Map<string, SurveyOptionItem[]>();
  for (const row of optionRows) {
    const list = byQuestion.get(row.questionId);
    if (list) list.push(row);
    else byQuestion.set(row.questionId, [row]);
  }

  return questions.map((q) => ({
    ...q,
    options: byQuestion.get(q.id) ?? [],
  }));
}

export async function getProfileSurveyAnswers(
  sql: Db,
  profileId: string,
): Promise<Record<string, SurveyAnswerValue>> {
  const rows = await sql<{
    questionId: string;
    selectedValues: string[] | null;
    textValue: string;
    otherText: string;
  }[]>`
    select question_id as "questionId",
           selected_values as "selectedValues",
           text_value as "textValue",
           other_text as "otherText"
    from public.profile_answers
    where profile_id = ${profileId}
  `;

  const result: Record<string, SurveyAnswerValue> = {};
  for (const row of rows) {
    result[row.questionId] = {
      selectedValues: row.selectedValues ?? [],
      textValue: row.textValue ?? "",
      otherText: row.otherText ?? "",
    };
  }
  return result;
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

/**
 * Executes an inline Admin Survey Builder change inside a transaction.
 * Renaming an option updates the option row AND remaps existing `profile_answers.selected_values`
 * so prior member selections follow the renamed label without duplicates.
 */
export async function applyAdminSurveyMutation(
  sql: Db,
  isAdmin: boolean,
  mutation: AdminSurveyMutation,
): Promise<AdminSurveyMutationResult> {
  if (!isAdmin) {
    return { ok: false, status: 403, error: "Only Admins can edit survey questions." };
  }

  return sql.begin(async (begun) => {
    const tx = begun as unknown as Db;

    if (mutation.action === "add_question") {
      const [maxRow] = await tx<{ maxOrder: number | null }[]>`
        select max(sort_order) as "maxOrder" from public.survey_questions
      `;
      const baseKey = slugifyQuestionKey(mutation.label);
      const uniqueKey = `${baseKey}_${crypto.randomUUID().slice(0, 6)}`;
      const nextOrder = (maxRow?.maxOrder ?? 0) + 10;

      await tx`
        insert into public.survey_questions (
          question_key, kind, label, help_text, placeholder,
          allow_other, required, hidden, is_built_in, sort_order
        )
        values (
          ${uniqueKey}, ${mutation.kind}, ${mutation.label}, ${mutation.helpText},
          ${mutation.placeholder}, ${mutation.allowOther}, ${mutation.required}, false, false, ${nextOrder}
        )
      `;
      return { ok: true, message: `Added survey question "${mutation.label}".` };
    }

    if (mutation.action === "update_question") {
      const updated = await tx<{ id: string }[]>`
        update public.survey_questions
        set label = ${mutation.label},
            help_text = ${mutation.helpText},
            placeholder = ${mutation.placeholder},
            allow_other = ${mutation.allowOther},
            required = ${mutation.required},
            hidden = ${mutation.hidden},
            updated_at = now()
        where id = ${mutation.questionId}
        returning id
      `;
      if (updated.length === 0) {
        return { ok: false, status: 404, error: "Survey question not found." };
      }
      return { ok: true, message: `Updated "${mutation.label}".` };
    }

    if (mutation.action === "move_question") {
      const ordered = await tx<{ id: string; sortOrder: number }[]>`
        select id, sort_order as "sortOrder"
        from public.survey_questions
        order by sort_order asc, created_at asc
        for update
      `;
      const idx = ordered.findIndex((q) => q.id === mutation.questionId);
      if (idx === -1) return { ok: false, status: 404, error: "Survey question not found." };
      const swapIdx = mutation.direction === "up" ? idx - 1 : idx + 1;
      if (swapIdx >= 0 && swapIdx < ordered.length) {
        const a = ordered[idx]!;
        const b = ordered[swapIdx]!;
        await tx`update public.survey_questions set sort_order = ${(swapIdx + 1) * 10}, updated_at = now() where id = ${a.id}`;
        await tx`update public.survey_questions set sort_order = ${(idx + 1) * 10}, updated_at = now() where id = ${b.id}`;
      }
      return { ok: true, message: "Question order updated." };
    }

    if (mutation.action === "add_option") {
      const [maxOpt] = await tx<{ maxOrder: number | null }[]>`
        select max(sort_order) as "maxOrder"
        from public.survey_options
        where question_id = ${mutation.questionId}
      `;
      const nextOrder = (maxOpt?.maxOrder ?? 0) + 10;
      await tx`
        insert into public.survey_options (question_id, label, sort_order, hidden)
        values (${mutation.questionId}, ${mutation.label}, ${nextOrder}, false)
        on conflict (question_id, lower(label)) do update
        set hidden = false
      `;
      return { ok: true, message: `Added option "${mutation.label}".` };
    }

    if (mutation.action === "toggle_option_hidden") {
      const updated = await tx<{ id: string }[]>`
        update public.survey_options
        set hidden = ${mutation.hidden}
        where id = ${mutation.optionId}
        returning id
      `;
      if (updated.length === 0) {
        return { ok: false, status: 404, error: "Survey option not found." };
      }
      return {
        ok: true,
        message: mutation.hidden ? "Option hidden from new responses." : "Option restored.",
      };
    }

    if (mutation.action === "rename_option") {
      const [opt] = await tx<{ id: string; questionId: string; label: string }[]>`
        select id, question_id as "questionId", label
        from public.survey_options
        where id = ${mutation.optionId}
        for update
      `;
      if (!opt) {
        return { ok: false, status: 404, error: "Survey option not found." };
      }
      const oldLabel = opt.label;
      if (oldLabel.trim() === mutation.label.trim()) {
        return { ok: true, message: "Option label unchanged." };
      }

      const [collision] = await tx<{ id: string }[]>`
        select id
        from public.survey_options
        where question_id = ${opt.questionId}
          and lower(label) = lower(${mutation.label})
          and id <> ${opt.id}
        limit 1
      `;
      if (collision) {
        return {
          ok: false,
          status: 409,
          error: `An option named "${mutation.label}" already exists on this question.`,
        };
      }

      await tx`
        update public.survey_options
        set label = ${mutation.label}
        where id = ${opt.id}
      `;

      const affected = await tx<{ profileId: string; selectedValues: string[] }[]>`
        select profile_id as "profileId", selected_values as "selectedValues"
        from public.profile_answers
        where question_id = ${opt.questionId}
          and ${oldLabel} = any(selected_values)
      `;
      for (const row of affected) {
        const remapped = remapRenamedOptionInValues(row.selectedValues, oldLabel, mutation.label);
        await tx`
          update public.profile_answers
          set selected_values = ${remapped}::text[],
              updated_at = now()
          where profile_id = ${row.profileId}
            and question_id = ${opt.questionId}
        `;
      }

      return { ok: true, message: `Renamed option to "${mutation.label}".` };
    }

    return { ok: false, status: 400, error: "Unsupported survey operation." };
  }) as Promise<AdminSurveyMutationResult>;
}
