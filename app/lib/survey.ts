/**
 * The Adult-Development Survey: its questions, members' answers, and the changes Admins make to it.
 */
import { isChecked, multilineField, textField, textFields } from "~/lib/form-fields";
import { isUuid } from "~/lib/uuid";

export type SurveyQuestionKind = "single_select" | "multi_select" | "short_text" | "long_text";

export type SurveyOptionItem = {
  id: string;
  questionId: string;
  label: string;
  sortOrder: number;
  hidden: boolean;
};

export type SurveyQuestionItem = {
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
  options: SurveyOptionItem[];
};

export type SurveyAnswerValue = {
  selectedValues: string[];
  textValue: string;
  otherText: string;
};

export const SHORT_ANSWER_MAX = 280;
export const LONG_ANSWER_MAX = 4000;
/** What a member writes beside "Other". */
export const OTHER_ANSWER_MAX = 240;

/** Whether a question is answered by choosing among its options, rather than by writing. */
export const hasOptions = (question: Pick<SurveyQuestionItem, "kind">): boolean =>
  question.kind === "single_select" || question.kind === "multi_select";

export const OTHER_OPTION_SENTINEL = "__other__";
/**
 * Parses and validates member survey answers submitted from `<SurveyForm />`.
 * Hidden questions are skipped; active option labels constrain single/multi-select answers,
 * and conditional `"Other"` free-text inputs capture up to 240 characters.
 */
export function parseSurveyAnswersFromFormData(
  questions: SurveyQuestionItem[],
  form: FormData,
):
  | { ok: true; answers: Record<string, SurveyAnswerValue> }
  | { ok: false; errors: Record<string, string>; draft: Record<string, SurveyAnswerValue> } {
  const answers: Record<string, SurveyAnswerValue> = {};
  const errors: Record<string, string> = {};

  for (const question of questions) {
    if (question.hidden) continue;

    const activeLabels = new Map<string, string>();
    for (const opt of question.options) {
      if (!opt.hidden) activeLabels.set(opt.label.toLowerCase(), opt.label);
    }

    if (!hasOptions(question)) {
      const limit = question.kind === "short_text" ? SHORT_ANSWER_MAX : LONG_ANSWER_MAX;
      const textValue = multilineField(form, `survey:${question.id}`);
      if (textValue.length > limit) {
        errors[question.id] = `Keep "${question.label}" under ${limit} characters.`;
      } else if (question.required && textValue.length === 0) {
        errors[question.id] = `Please answer "${question.label}".`;
      }
      answers[question.id] = { selectedValues: [], textValue, otherText: "" };
      continue;
    }

    const rawValues = textFields(form, `survey:${question.id}`).filter(Boolean);
    const otherChecked = rawValues.includes(OTHER_OPTION_SENTINEL);
    const rawOtherText = question.allowOther
      ? textField(form, `survey_other:${question.id}`).slice(0, OTHER_ANSWER_MAX)
      : "";
    const otherText =
      question.allowOther && (otherChecked || (question.kind === "multi_select" && rawOtherText.length > 0))
        ? rawOtherText
        : "";

    const selectedValues: string[] = [];
    for (const candidate of rawValues) {
      if (candidate === OTHER_OPTION_SENTINEL) continue;
      const canonical = activeLabels.get(candidate.toLowerCase());
      if (canonical && !selectedValues.includes(canonical)) {
        selectedValues.push(canonical);
      }
    }

    if (question.kind === "single_select" && selectedValues.length > 1) {
      selectedValues.splice(1);
    }

    if (question.required && selectedValues.length === 0 && !otherText) {
      errors[question.id] = `Please select an option for "${question.label}".`;
    }

    answers[question.id] = { selectedValues, textValue: "", otherText };
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors, draft: answers };
  }
  return { ok: true, answers };
}

/**
 * Remaps `oldLabel` to `newLabel` inside stored `selected_values` arrays, preserving order
 * and removing duplicates when both were present.
 */
export function remapRenamedOptionInValues(
  values: readonly string[],
  oldLabel: string,
  newLabel: string,
): string[] {
  const oldLower = oldLabel.trim().toLowerCase();
  const nextTrimmed = newLabel.trim();
  const out: string[] = [];
  const seen = new Set<string>();

  for (const raw of values) {
    const mapped = raw.trim().toLowerCase() === oldLower ? nextTrimmed : raw;
    if (!mapped) continue;
    const key = mapped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(mapped);
  }
  return out;
}

export type AdminSurveyMutation =
  | {
      action: "add_question";
      label: string;
      kind: SurveyQuestionKind;
      helpText: string;
      placeholder: string;
      allowOther: boolean;
      required: boolean;
    }
  | {
      action: "update_question";
      questionId: string;
      label: string;
      helpText: string;
      placeholder: string;
      allowOther: boolean;
      required: boolean;
      hidden: boolean;
    }
  | {
      action: "move_question";
      questionId: string;
      direction: "up" | "down";
    }
  | {
      action: "add_option";
      questionId: string;
      label: string;
    }
  | {
      action: "rename_option";
      optionId: string;
      label: string;
    }
  | {
      action: "toggle_option_hidden";
      optionId: string;
      hidden: boolean;
    };

export function parseAdminSurveyMutation(
  form: FormData,
): { ok: true; mutation: AdminSurveyMutation } | { ok: false; error: string } {
  const action = textField(form, "surveyAction");

  if (action === "add_question") {
    const label = textField(form, "label");
    const kind = textField(form, "kind") as SurveyQuestionKind;
    if (label.length < 2 || label.length > 160) {
      return { ok: false, error: "Question label must be between 2 and 160 characters." };
    }
    if (!["single_select", "multi_select", "short_text", "long_text"].includes(kind)) {
      return { ok: false, error: "Choose a valid question type." };
    }
    return {
      ok: true,
      mutation: {
        action,
        label,
        kind,
        helpText: textField(form, "helpText").slice(0, 300),
        placeholder: textField(form, "placeholder").slice(0, 160),
        allowOther: isChecked(form, "allowOther"),
        required: isChecked(form, "required"),
      },
    };
  }

  if (action === "update_question") {
    const questionId = textField(form, "questionId");
    const label = textField(form, "label");
    if (!isUuid(questionId)) return { ok: false, error: "Unknown survey question." };
    if (label.length < 2 || label.length > 160) {
      return { ok: false, error: "Question label must be between 2 and 160 characters." };
    }
    return {
      ok: true,
      mutation: {
        action,
        questionId,
        label,
        helpText: textField(form, "helpText").slice(0, 300),
        placeholder: textField(form, "placeholder").slice(0, 160),
        allowOther: isChecked(form, "allowOther"),
        required: isChecked(form, "required"),
        hidden: isChecked(form, "hidden"),
      },
    };
  }

  if (action === "move_question") {
    const questionId = textField(form, "questionId");
    const direction = textField(form, "direction");
    if (!isUuid(questionId) || (direction !== "up" && direction !== "down")) {
      return { ok: false, error: "Invalid question reorder request." };
    }
    return { ok: true, mutation: { action, questionId, direction } };
  }

  if (action === "add_option") {
    const questionId = textField(form, "questionId");
    const label = textField(form, "label");
    if (!isUuid(questionId)) return { ok: false, error: "Unknown survey question." };
    if (label.length < 1 || label.length > 100) {
      return { ok: false, error: "Option label must be 1 to 100 characters." };
    }
    return { ok: true, mutation: { action, questionId, label } };
  }

  if (action === "rename_option") {
    const optionId = textField(form, "optionId");
    const label = textField(form, "label");
    if (!isUuid(optionId)) return { ok: false, error: "Unknown survey option." };
    if (label.length < 1 || label.length > 100) {
      return { ok: false, error: "Option label must be 1 to 100 characters." };
    }
    return { ok: true, mutation: { action, optionId, label } };
  }

  if (action === "toggle_option_hidden") {
    const optionId = textField(form, "optionId");
    if (!isUuid(optionId)) return { ok: false, error: "Unknown survey option." };
    return {
      ok: true,
      mutation: {
        action,
        optionId,
        hidden: textField(form, "hidden") === "1" || textField(form, "hidden") === "true",
      },
    };
  }

  return { ok: false, error: "Unknown survey action." };
}

export function slugifyQuestionKey(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return slug || "question";
}
