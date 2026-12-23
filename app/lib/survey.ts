/**
 * The Adult-Development Survey: its questions, members' answers, and the changes Admins make to it.
 */
import { isChecked, readMultiline, readText, readTexts } from "~/lib/form-fields";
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
      const textValue = readMultiline(form, `survey:${question.id}`);
      if (textValue.length > limit) {
        errors[question.id] = `Keep "${question.label}" under ${limit} characters.`;
      } else if (question.required && textValue.length === 0) {
        errors[question.id] = `Please answer "${question.label}".`;
      }
      answers[question.id] = { selectedValues: [], textValue, otherText: "" };
      continue;
    }

    const rawValues = readTexts(form, `survey:${question.id}`).filter(Boolean);
    const otherChecked = rawValues.includes(OTHER_OPTION_SENTINEL);
    const rawOtherText = question.allowOther
      ? readText(form, `survey_other:${question.id}`).slice(0, OTHER_ANSWER_MAX)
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

const QUESTION_KINDS: readonly SurveyQuestionKind[] = ["single_select", "multi_select", "short_text", "long_text"];

/** Parses one of the survey builder's forms, by its `surveyAction`. */
export function parseAdminSurveyMutation(
  form: FormData,
): { ok: true; mutation: AdminSurveyMutation } | { ok: false; error: string } {
  const accept = (mutation: AdminSurveyMutation) => ({ ok: true as const, mutation });
  const refuse = (error: string) => ({ ok: false as const, error });

  const questionId = readText(form, "questionId");
  const optionId = readText(form, "optionId");
  const label = readText(form, "label");
  const wording = {
    label,
    helpText: readText(form, "helpText").slice(0, 300),
    placeholder: readText(form, "placeholder").slice(0, 160),
    allowOther: isChecked(form, "allowOther"),
    required: isChecked(form, "required"),
  };
  const goodQuestionLabel = label.length >= 2 && label.length <= 160;
  const goodOptionLabel = label.length >= 1 && label.length <= 100;

  const action = readText(form, "surveyAction");
  switch (action) {
    case "add_question": {
      const kind = QUESTION_KINDS.find((known) => known === readText(form, "kind"));
      if (!goodQuestionLabel) return refuse("Question label must be between 2 and 160 characters.");
      return kind ? accept({ action, kind, ...wording }) : refuse("Choose a valid question type.");
    }
    case "update_question":
      if (!isUuid(questionId)) return refuse("Unknown survey question.");
      if (!goodQuestionLabel) return refuse("Question label must be between 2 and 160 characters.");
      return accept({ action, questionId, ...wording, hidden: isChecked(form, "hidden") });
    case "move_question": {
      const direction = readText(form, "direction");
      return isUuid(questionId) && (direction === "up" || direction === "down")
        ? accept({ action, questionId, direction })
        : refuse("Invalid question reorder request.");
    }
    case "add_option":
      if (!isUuid(questionId)) return refuse("Unknown survey question.");
      return goodOptionLabel ? accept({ action, questionId, label }) : refuse("Option label must be 1 to 100 characters.");
    case "rename_option":
      if (!isUuid(optionId)) return refuse("Unknown survey option.");
      return goodOptionLabel ? accept({ action, optionId, label }) : refuse("Option label must be 1 to 100 characters.");
    case "toggle_option_hidden":
      return isUuid(optionId)
        ? accept({ action, optionId, hidden: readText(form, "hidden") === "1" })
        : refuse("Unknown survey option.");
    default:
      return refuse("Unknown survey action.");
  }
}

export function slugifyQuestionKey(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return slug || "question";
}
