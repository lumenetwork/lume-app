import { z } from "zod";

import { parseFields, readMultiline, readText } from "~/lib/form-fields";
import { emailField, introductionField, locationField, nameFields, shortBioField, timeZoneField } from "~/lib/person-fields";

export type OnboardingState = {
  status: "visitor" | "pending" | "active" | "deactivated";
  hasUnclaimedArchive: boolean;
  profileCompletedAt: Date | null;
  introductionCompletedAt: Date | null;
};

/** Determines where an authenticated user should land next based on status and onboarding progress. */
export function nextOnboardingPath(state: OnboardingState): string {
  if (state.status === "deactivated") return "/deactivated";
  if (state.hasUnclaimedArchive) return "/claim";
  if (state.status === "pending") return "/pending";
  if (state.status !== "active") return "/sign-in";
  if (!state.profileCompletedAt) return "/welcome/profile";
  if (!state.introductionCompletedAt) return "/welcome/introduction";
  return "/dashboard";
}

const applicationSchema = z.object({
  ...nameFields,
  email: emailField,
  location: locationField,
  countryCode: z.string().length(2, "Select your country."),
  introduction: introductionField.min(20, "Share a short introduction (at least 20 characters)."),
  referralNote: z
    .string()
    .max(500, "Keep this under 500 characters.")
    .transform((note) => note || null),
});

/** Parses the application on `/sign-up`. */
export function parseColdApplicationForm(form: FormData) {
  const fields = {
    firstName: readText(form, "firstName"),
    lastName: readText(form, "lastName"),
    email: readText(form, "email"),
    location: readText(form, "location"),
    countryCode: readText(form, "countryCode").toUpperCase(),
    introduction: readMultiline(form, "introduction"),
    referralNote: readText(form, "referralNote"),
  };
  const parsed = parseFields(applicationSchema, fields);
  return parsed.ok ? parsed : { ...parsed, fields };
}

const welcomeProfileSchema = z.object({
  ...nameFields,
  location: locationField,
  countryCode: z.string().length(2, "Select your country."),
  timeZone: timeZoneField("Select your time zone."),
});

export type WelcomeProfile = z.output<typeof welcomeProfileSchema>;

/** Parses the first welcome step. */
export function parseWelcomeProfileForm(form: FormData) {
  const fields = {
    firstName: readText(form, "firstName"),
    lastName: readText(form, "lastName"),
    location: readText(form, "location"),
    countryCode: readText(form, "countryCode").toUpperCase(),
    timeZone: readText(form, "timeZone"),
  };
  const parsed = parseFields(welcomeProfileSchema, fields);
  return parsed.ok ? parsed : { ...parsed, fields };
}

const welcomeIntroSchema = z.object({
  shortBio: shortBioField.transform((bio) => bio || null),
  introduction: introductionField.min(10, "Tell the community a little about yourself (at least 10 characters)."),
});

export type WelcomeIntro = z.output<typeof welcomeIntroSchema>;

/** Parses the second welcome step. Its one error is shown above both fields. */
export function parseWelcomeIntroForm(form: FormData):
  | { ok: true; shortBio: string | null; introduction: string }
  | { ok: false; error: string; shortBio: string; introduction: string } {
  const fields = { shortBio: readText(form, "shortBio"), introduction: readMultiline(form, "introduction") };
  const parsed = parseFields(welcomeIntroSchema, fields);
  if (parsed.ok) return { ok: true, ...parsed.value };
  return { ok: false, error: parsed.errors.shortBio ?? parsed.errors.introduction!, ...fields };
}
