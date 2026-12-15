import { z } from "zod";

import { normalizeEmail } from "~/lib/validation";

export type OnboardingState = {
  status: "visitor" | "pending" | "active" | "deactivated";
  hasUnclaimedArchive: boolean;
  agreementsAcceptedAt: Date | null;
  profileCompletedAt: Date | null;
  introductionCompletedAt: Date | null;
};

/** Determines where an authenticated user should land next based on status and onboarding progress. */
export function nextOnboardingPath(state: OnboardingState): string {
  if (state.status === "deactivated") return "/deactivated";
  if (state.hasUnclaimedArchive) return "/claim";
  if (state.status === "pending") return "/pending";
  if (state.status !== "active") return "/sign-in";
  if (!state.agreementsAcceptedAt) return "/welcome/agreements";
  if (!state.profileCompletedAt) return "/welcome/profile";
  if (!state.introductionCompletedAt) return "/welcome/introduction";
  return "/dashboard";
}

function field(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

const claimSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100),
  lastName: z.string().trim().min(1, "Enter your last name.").max(100),
  location: z.string().trim().min(1, "Enter your city or region.").max(160),
  countryCode: z.string().trim().length(2, "Select your country."),
  shortBio: z.string().trim().max(200, "Keep your short bio to 200 characters."),
  introduction: z.string().trim().min(10, "Share a brief introduction (at least 10 characters).").max(5000),
  agreed: z.literal(true, { message: "Please agree to Lume's community ethos to continue." }),
});

export function parseClaimForm(form: FormData):
  | {
      ok: true;
      value: {
        firstName: string;
        lastName: string;
        location: string;
        countryCode: string;
        shortBio: string | null;
        introduction: string;
      };
    }
  | { ok: false; errors: Record<string, string>; fields: Record<string, string> } {
  const fields = {
    firstName: field(form, "firstName").trim(),
    lastName: field(form, "lastName").trim(),
    location: field(form, "location").trim(),
    countryCode: field(form, "countryCode").trim().toUpperCase(),
    shortBio: field(form, "shortBio").trim(),
    introduction: field(form, "introduction").trim(),
  };
  const parsed = claimSchema.safeParse({
    ...fields,
    agreed: form.get("agreed") === "on",
  });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const k = String(issue.path[0] ?? "form");
      if (!errors[k]) errors[k] = issue.message;
    }
    return { ok: false, errors, fields };
  }
  return {
    ok: true,
    value: {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      location: parsed.data.location,
      countryCode: parsed.data.countryCode,
      shortBio: parsed.data.shortBio || null,
      introduction: parsed.data.introduction,
    },
  };
}

const applicationSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100),
  lastName: z.string().trim().min(1, "Enter your last name.").max(100),
  email: z
    .string()
    .transform((v) => normalizeEmail(v))
    .refine((v): v is string => v !== null, "Enter a valid email address."),
  location: z.string().trim().min(1, "Enter your city or region.").max(160),
  countryCode: z.string().trim().length(2, "Select your country."),
  introduction: z.string().trim().min(20, "Share a short introduction (at least 20 characters).").max(5000),
  referralNote: z.string().trim().max(500),
  agreed: z.literal(true, { message: "Please agree to Lume's community ethos to apply." }),
});

export function parseColdApplicationForm(form: FormData):
  | {
      ok: true;
      value: {
        firstName: string;
        lastName: string;
        email: string;
        location: string;
        countryCode: string;
        introduction: string;
        referralNote: string | null;
      };
    }
  | { ok: false; errors: Record<string, string>; fields: Record<string, string> } {
  const fields = {
    firstName: field(form, "firstName").trim(),
    lastName: field(form, "lastName").trim(),
    email: field(form, "email").trim(),
    location: field(form, "location").trim(),
    countryCode: field(form, "countryCode").trim().toUpperCase(),
    introduction: field(form, "introduction").trim(),
    referralNote: field(form, "referralNote").trim(),
  };
  const parsed = applicationSchema.safeParse({
    ...fields,
    agreed: form.get("agreed") === "on",
  });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const k = String(issue.path[0] ?? "form");
      if (!errors[k]) errors[k] = issue.message;
    }
    return { ok: false, errors, fields };
  }
  return {
    ok: true,
    value: {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      email: parsed.data.email!,
      location: parsed.data.location,
      countryCode: parsed.data.countryCode,
      introduction: parsed.data.introduction,
      referralNote: parsed.data.referralNote || null,
    },
  };
}

const welcomeProfileSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100),
  lastName: z.string().trim().min(1, "Enter your last name.").max(100),
  location: z.string().trim().min(1, "Enter your city or region.").max(160),
  countryCode: z.string().trim().length(2, "Select your country."),
  timeZone: z.string().trim().min(1, "Select your time zone.").max(80),
  shortBio: z.string().trim().max(200, "Keep your short bio to 200 characters."),
});

export function parseWelcomeProfileForm(form: FormData):
  | {
      ok: true;
      value: {
        firstName: string;
        lastName: string;
        location: string;
        countryCode: string;
        timeZone: string;
        shortBio: string | null;
      };
    }
  | { ok: false; errors: Record<string, string>; fields: Record<string, string> } {
  const fields = {
    firstName: field(form, "firstName").trim(),
    lastName: field(form, "lastName").trim(),
    location: field(form, "location").trim(),
    countryCode: field(form, "countryCode").trim().toUpperCase(),
    timeZone: field(form, "timeZone").trim(),
    shortBio: field(form, "shortBio").trim(),
  };
  const parsed = welcomeProfileSchema.safeParse(fields);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const k = String(issue.path[0] ?? "form");
      if (!errors[k]) errors[k] = issue.message;
    }
    return { ok: false, errors, fields };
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
    },
  };
}

const welcomeIntroSchema = z.object({
  introduction: z
    .string()
    .trim()
    .min(10, "Tell the community a little about yourself (at least 10 characters).")
    .max(5000),
});

export function parseWelcomeIntroForm(form: FormData):
  | { ok: true; introduction: string }
  | { ok: false; error: string; introduction: string } {
  const introduction = field(form, "introduction").trim();
  const parsed = welcomeIntroSchema.safeParse({ introduction });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check your introduction.",
      introduction,
    };
  }
  return { ok: true, introduction: parsed.data.introduction };
}
