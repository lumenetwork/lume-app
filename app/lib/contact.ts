import { z } from "zod";

import { multilineField, parseFields, textField } from "~/lib/form-fields";
import { emailField, nameFields } from "~/lib/person-fields";

const contactSchema = z.object({
  ...nameFields,
  email: emailField,
  phone: z
    .string()
    .max(40, "Keep your phone number under 40 characters.")
    .transform((phone) => phone || null),
  message: z
    .string()
    .min(10, "Tell us a little more (at least 10 characters).")
    .max(5000, "Keep your message under 5,000 characters."),
});

/** What the Contact form's visitor typed, for showing the form again. */
export type ContactFormFields = z.input<typeof contactSchema>;
export type ContactMessage = z.output<typeof contactSchema>;

/** Parses the public Contact form. */
export function parseContactForm(form: FormData) {
  const fields: ContactFormFields = {
    firstName: textField(form, "firstName"),
    lastName: textField(form, "lastName"),
    email: textField(form, "email"),
    phone: textField(form, "phone"),
    message: multilineField(form, "message"),
  };
  const parsed = parseFields(contactSchema, fields);
  return parsed.ok ? parsed : { ...parsed, fields };
}
