/** Reading and checking the fields of a posted form. A missing field reads as empty. */
import type { z } from "zod";

/** A one-line field, trimmed. */
export function textField(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** A textarea, trimmed. Browsers send its line breaks as CRLF; this gives them back as the `\n` the page counts. */
export function multilineField(form: FormData, name: string): string {
  return textField(form, name).replace(/\r\n/g, "\n");
}

/** Every value of a repeated one-line field, trimmed. */
export function textFields(form: FormData, name: string): string[] {
  return form.getAll(name).map((value) => (typeof value === "string" ? value.trim() : ""));
}

/** Whether a checkbox without a `value` is ticked. */
export function isChecked(form: FormData, name: string): boolean {
  return form.get(name) === "on";
}

/** Checks `fields` against `schema`, giving the parsed values or the first message for each field. */
export function parseFields<Schema extends z.ZodObject>(
  schema: Schema,
  fields: z.input<Schema>,
): { ok: true; value: z.output<Schema> } | { ok: false; errors: Partial<Record<keyof z.output<Schema>, string>> } {
  const parsed = schema.safeParse(fields);
  if (parsed.success) return { ok: true, value: parsed.data };
  const errors: Partial<Record<keyof z.output<Schema>, string>> = {};
  for (const { path, message } of parsed.error.issues) errors[path[0] as keyof z.output<Schema>] ??= message;
  return { ok: false, errors };
}
