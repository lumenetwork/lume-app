/**
 * Pure domain logic for schema-driven Adult-Development Surveys, Admin Question Builder
 * mutations, profile & private address validation, contact links, and organization search.
 */
import { z } from "zod";

import { isSafePublicHttpUrl } from "./legacy-import";
import { IMAGE_KEY } from "./media";
import { isValidTimeZone } from "./zoned-time";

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

export type ContactLinkKind = "website" | "linkedin" | "mastodon" | "other";

export type ContactLink = {
  kind: ContactLinkKind;
  label: string;
  url: string;
};

export type OrgOption = {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  logoR2Key: string | null;
  description: string;
};

export type OrgAffiliationInput = {
  organizationId: string;
  roleTitle: string;
};

export const OTHER_OPTION_SENTINEL = "__other__";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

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

    if (question.kind === "short_text" || question.kind === "long_text") {
      const limit = question.kind === "short_text" ? 280 : 4000;
      const textValue = field(form, `survey:${question.id}`).trim();
      if (textValue.length > limit) {
        errors[question.id] = `Keep "${question.label}" under ${limit} characters.`;
      } else if (question.required && textValue.length === 0) {
        errors[question.id] = `Please answer "${question.label}".`;
      }
      answers[question.id] = { selectedValues: [], textValue, otherText: "" };
      continue;
    }

    const rawValues = form.getAll(`survey:${question.id}`).map((v) => String(v).trim()).filter(Boolean);
    const otherChecked = rawValues.includes(OTHER_OPTION_SENTINEL);
    const rawOtherText = question.allowOther
      ? field(form, `survey_other:${question.id}`).trim().slice(0, 240)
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
  const action = field(form, "surveyAction").trim();

  if (action === "add_question") {
    const label = field(form, "label").trim();
    const kind = field(form, "kind").trim() as SurveyQuestionKind;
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
        helpText: field(form, "helpText").trim().slice(0, 300),
        placeholder: field(form, "placeholder").trim().slice(0, 160),
        allowOther: form.get("allowOther") === "on",
        required: form.get("required") === "on",
      },
    };
  }

  if (action === "update_question") {
    const questionId = field(form, "questionId").trim();
    const label = field(form, "label").trim();
    if (!UUID_RE.test(questionId)) return { ok: false, error: "Unknown survey question." };
    if (label.length < 2 || label.length > 160) {
      return { ok: false, error: "Question label must be between 2 and 160 characters." };
    }
    return {
      ok: true,
      mutation: {
        action,
        questionId,
        label,
        helpText: field(form, "helpText").trim().slice(0, 300),
        placeholder: field(form, "placeholder").trim().slice(0, 160),
        allowOther: form.get("allowOther") === "on",
        required: form.get("required") === "on",
        hidden: form.get("hidden") === "on",
      },
    };
  }

  if (action === "move_question") {
    const questionId = field(form, "questionId").trim();
    const direction = field(form, "direction").trim();
    if (!UUID_RE.test(questionId) || (direction !== "up" && direction !== "down")) {
      return { ok: false, error: "Invalid question reorder request." };
    }
    return { ok: true, mutation: { action, questionId, direction } };
  }

  if (action === "add_option") {
    const questionId = field(form, "questionId").trim();
    const label = field(form, "label").trim();
    if (!UUID_RE.test(questionId)) return { ok: false, error: "Unknown survey question." };
    if (label.length < 1 || label.length > 100) {
      return { ok: false, error: "Option label must be 1 to 100 characters." };
    }
    return { ok: true, mutation: { action, questionId, label } };
  }

  if (action === "rename_option") {
    const optionId = field(form, "optionId").trim();
    const label = field(form, "label").trim();
    if (!UUID_RE.test(optionId)) return { ok: false, error: "Unknown survey option." };
    if (label.length < 1 || label.length > 100) {
      return { ok: false, error: "Option label must be 1 to 100 characters." };
    }
    return { ok: true, mutation: { action, optionId, label } };
  }

  if (action === "toggle_option_hidden") {
    const optionId = field(form, "optionId").trim();
    if (!UUID_RE.test(optionId)) return { ok: false, error: "Unknown survey option." };
    return {
      ok: true,
      mutation: {
        action,
        optionId,
        hidden: field(form, "hidden") === "1" || field(form, "hidden") === "true",
      },
    };
  }

  return { ok: false, error: "Unknown survey action." };
}

export type ParsedProfileEdit = {
  firstName: string;
  lastName: string;
  location: string;
  countryCode: string;
  timeZone: string;
  shortBio: string | null;
  introduction: string;
  avatarR2Key: string | null;
  showEmail: boolean;
  contactLinks: ContactLink[];
  affiliations: OrgAffiliationInput[];
};

const profileSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100),
  lastName: z.string().trim().min(1, "Enter your last name.").max(100),
  location: z.string().trim().min(1, "Enter your city or region.").max(160),
  countryCode: z.string().trim().length(2, "Select a valid country."),
  timeZone: z
    .string()
    .trim()
    .min(1, "Enter a time zone.")
    .max(80)
    .refine(isValidTimeZone, "Choose a time zone from the list."),
  shortBio: z.string().trim().max(200, "Keep your short bio to 200 characters."),
  introduction: z.string().trim().max(5000, "Keep your introduction under 5,000 characters."),
});

const DEFAULT_LINK_LABELS: Record<ContactLinkKind, string> = {
  website: "Website",
  linkedin: "LinkedIn",
  mastodon: "Mastodon",
  other: "Link",
};

export function parseProfileEditForm(form: FormData):
  | { ok: true; value: ParsedProfileEdit }
  | { ok: false; errors: Record<string, string> } {
  const base = {
    firstName: field(form, "firstName").trim(),
    lastName: field(form, "lastName").trim(),
    location: field(form, "location").trim(),
    countryCode: field(form, "countryCode").trim().toUpperCase(),
    timeZone: field(form, "timeZone").trim(),
    shortBio: field(form, "shortBio").trim(),
    introduction: field(form, "introduction").trim(),
  };

  const errors: Record<string, string> = {};
  const parsed = profileSchema.safeParse(base);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!errors[key]) errors[key] = issue.message;
    }
  }

  const rawAvatar = field(form, "avatarR2Key").trim();
  let avatarR2Key: string | null = null;
  if (rawAvatar) {
    if (!IMAGE_KEY.test(rawAvatar)) {
      errors.avatarR2Key = "Invalid avatar image key.";
    } else {
      avatarR2Key = rawAvatar;
    }
  }

  const linkKinds = form.getAll("contactLinkKind").map((v) => String(v).trim());
  const linkLabels = form.getAll("contactLinkLabel").map((v) => String(v).trim());
  const linkUrls = form.getAll("contactLinkUrl").map((v) => String(v).trim());
  const contactLinks: ContactLink[] = [];

  for (let i = 0; i < Math.min(linkUrls.length, 6); i++) {
    const rawUrl = linkUrls[i] ?? "";
    if (!rawUrl) continue;
    const safeUrl = isSafePublicHttpUrl(rawUrl);
    if (!safeUrl) {
      errors.contactLinks = "All contact links must be valid public http(s) URLs.";
      break;
    }
    const rawKind = linkKinds[i];
    const kind: ContactLinkKind =
      rawKind === "website" || rawKind === "linkedin" || rawKind === "mastodon" ? rawKind : "other";
    const label = (linkLabels[i] ?? "").slice(0, 60) || DEFAULT_LINK_LABELS[kind];
    contactLinks.push({ kind, label, url: safeUrl });
  }

  const orgIds = form.getAll("affiliationOrgId").map((v) => String(v).trim());
  const orgRoles = form.getAll("affiliationRoleTitle").map((v) => String(v).trim());
  const affiliations: OrgAffiliationInput[] = [];
  const seenOrgs = new Set<string>();
  for (let i = 0; i < orgIds.length; i++) {
    const orgId = orgIds[i] ?? "";
    if (!UUID_RE.test(orgId) || seenOrgs.has(orgId)) continue;
    seenOrgs.add(orgId);
    affiliations.push({
      organizationId: orgId,
      roleTitle: (orgRoles[i] ?? "").slice(0, 160),
    });
  }

  if (Object.keys(errors).length > 0 || !parsed.success) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      location: parsed.data.location,
      countryCode: parsed.data.countryCode,
      timeZone: parsed.data.timeZone,
      shortBio: parsed.data.shortBio || null,
      introduction: parsed.data.introduction,
      avatarR2Key,
      showEmail: form.get("showEmail") === "on",
      contactLinks,
      affiliations,
    },
  };
}

export type PrivateAddressInput = {
  addressLine1: string;
  addressLine2: string;
  city: string;
  stateRegion: string;
  postalCode: string;
  countryCode: string;
};

export function parsePrivateAddressForm(form: FormData):
  | { ok: true; value: PrivateAddressInput }
  | { ok: false; error: string } {
  const addressLine1 = field(form, "addressLine1").trim().slice(0, 200);
  const addressLine2 = field(form, "addressLine2").trim().slice(0, 200);
  const city = field(form, "city").trim().slice(0, 120);
  const stateRegion = field(form, "stateRegion").trim().slice(0, 120);
  const postalCode = field(form, "postalCode").trim().slice(0, 40);
  const hasAny = Boolean(addressLine1 || addressLine2 || city || stateRegion || postalCode);
  // Blank until the member picks one, and blank again when they clear the address.
  const countryCode = hasAny ? field(form, "addressCountryCode").trim().toUpperCase().slice(0, 2) : "";

  if (countryCode && !/^[A-Z]{2}$/.test(countryCode)) {
    return { ok: false, error: "Select a valid 2-letter country code." };
  }
  if (hasAny && (!addressLine1 || !city)) {
    return { ok: false, error: "Enter at least Street Line 1 and City to save your mailing address." };
  }

  return {
    ok: true,
    value: { addressLine1, addressLine2, city, stateRegion, postalCode, countryCode },
  };
}

export function slugifyQuestionKey(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return slug || "question";
}

export function slugifyOrganizationName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || "organization";
}

export function normalizeOrgQuery(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) matrix[i]![0] = i;
  for (let j = 0; j < cols; j++) matrix[0]![j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i]![j] = Math.min(
        matrix[i - 1]![j]! + 1,
        matrix[i]![j - 1]! + 1,
        matrix[i - 1]![j - 1]! + cost,
      );
    }
  }
  return matrix[a.length]![b.length]!;
}

export function scoreOrgMatch(query: string, name: string): number {
  const q = normalizeOrgQuery(query);
  const n = normalizeOrgQuery(name);
  if (!q) return 0;
  if (n === q) return 1000;
  if (n.startsWith(q)) return 900 - Math.min(n.length - q.length, 50);
  if (n.includes(q)) return 700 - Math.min(n.indexOf(q), 50);

  const qTokens = q.split(" ").filter(Boolean);
  const nTokens = n.split(" ").filter(Boolean);
  let tokenHits = 0;
  for (const qt of qTokens) {
    if (nTokens.some((nt) => nt.startsWith(qt) || qt.startsWith(nt) || levenshtein(qt, nt) <= 1)) {
      tokenHits += 1;
    }
  }
  if (tokenHits) return 400 + tokenHits * 80;

  const dist = levenshtein(q, n);
  const maxLen = Math.max(q.length, n.length);
  if (maxLen && dist / maxLen <= 0.35) return 300 - dist * 10;
  if (maxLen && dist <= 3) return 200 - dist * 20;
  return -1;
}

export function searchOrganizations<T extends Pick<OrgOption, "name">>(
  orgs: readonly T[],
  query: string,
  limit = 8,
): T[] {
  const q = normalizeOrgQuery(query);
  if (!q) return orgs.slice(0, limit);
  return orgs
    .map((org) => ({ org, score: scoreOrgMatch(q, org.name) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score || a.org.name.localeCompare(b.org.name))
    .slice(0, limit)
    .map((entry) => entry.org);
}
