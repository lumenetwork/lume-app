import { z } from "zod";

/** Trims and lowercases an email address, or returns null when it isn't plausibly one. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export type ContactFormValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  message: string;
};

export type ContactFormFields = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  message: string;
};

export type ContactFormResult =
  | { ok: true; value: ContactFormValues }
  | { ok: false; errors: Partial<Record<keyof ContactFormFields, string>>; fields: ContactFormFields };

const contactSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(100, "Keep your first name under 100 characters."),
  lastName: z.string().trim().min(1, "Enter your last name.").max(100, "Keep your last name under 100 characters."),
  email: z
    .string()
    .transform((v) => normalizeEmail(v))
    .refine((v): v is string => v !== null, "Enter a valid email address."),
  phone: z.string().trim().max(40, "Keep your phone number under 40 characters."),
  message: z
    .string()
    .trim()
    .min(10, "Tell us a little more (at least 10 characters).")
    .max(5000, "Keep your message under 5,000 characters."),
});

function fieldString(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

export function parseContactForm(form: FormData): ContactFormResult {
  const fields: ContactFormFields = {
    firstName: fieldString(form, "firstName").trim(),
    lastName: fieldString(form, "lastName").trim(),
    email: fieldString(form, "email").trim(),
    phone: fieldString(form, "phone").trim(),
    message: fieldString(form, "message").trim(),
  };

  const parsed = contactSchema.safeParse(fields);
  if (!parsed.success) {
    const errors: Partial<Record<keyof ContactFormFields, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof ContactFormFields | undefined;
      if (key && !errors[key]) errors[key] = issue.message;
    }
    return { ok: false, errors, fields };
  }

  return {
    ok: true,
    value: {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      email: parsed.data.email!,
      phone: parsed.data.phone || null,
      message: parsed.data.message,
    },
  };
}
