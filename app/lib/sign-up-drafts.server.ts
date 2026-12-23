import type { Db } from "~/lib/db.server";
import { normalizeEmail } from "~/lib/validation";

export type SignUpDraft = {
  firstName: string;
  lastName: string;
  location: string;
  countryCode: string;
  introduction: string;
};

/**
 * The unexpired `/sign-up` form a member filled in under this email, which prefills their welcome
 * steps. It reaches the profile only through those steps, which the signed-in member submits: the
 * form takes any email, so a draft may not be theirs.
 */
export async function getSignUpDraft(sql: Db, rawEmail: string | null): Promise<SignUpDraft | null> {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;

  const [draft] = await sql<SignUpDraft[]>`
    select first_name as "firstName",
           last_name as "lastName",
           location,
           country_code as "countryCode",
           introduction
    from public.application_drafts
    where email = ${email} and expires_at > now()
    limit 1
  `;
  return draft ?? null;
}

export async function deleteSignUpDraft(sql: Db, rawEmail: string | null): Promise<void> {
  await sql`delete from public.application_drafts where email = ${normalizeEmail(rawEmail)}`;
}
