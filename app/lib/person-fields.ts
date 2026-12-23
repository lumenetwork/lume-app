/** The rules for fields that several forms ask people for, so each form checks and words them alike. */
import { z } from "zod";

import { normalizeEmail } from "~/lib/validation";
import { isValidTimeZone } from "~/lib/zoned-time";

export const INTRODUCTION_MAX = 5000;
export const SHORT_BIO_MAX = 200;

export const nameFields = {
  firstName: z.string().min(1, "Enter your first name.").max(100, "Keep your first name under 100 characters."),
  lastName: z.string().min(1, "Enter your last name.").max(100, "Keep your last name under 100 characters."),
};

export const locationField = z.string().min(1, "Enter your city or region.").max(160, "Keep your city or region under 160 characters.");

export const emailField = z.string().transform((value, context) => {
  const email = normalizeEmail(value);
  if (email) return email;
  context.addIssue("Enter a valid email address.");
  return z.NEVER;
});

/** A time zone's IANA name. `missing` is the message when it's empty. */
export const timeZoneField = (missing: string) =>
  z.string().min(1, missing).max(80).refine(isValidTimeZone, "Choose a time zone from the list.");

export const shortBioField = z.string().max(SHORT_BIO_MAX, `Keep your short bio to ${SHORT_BIO_MAX} characters.`);

export const introductionField = z.string().max(INTRODUCTION_MAX, "Keep your introduction under 5,000 characters.");
