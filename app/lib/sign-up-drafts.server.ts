/**
 * What someone filled in on `/sign-up`, kept under their email until they prove it's theirs by
 * signing in. Then it becomes an application or, for a returning member, fills in their welcome steps.
 */
import type { Db } from "~/lib/db.server";
import { fullName } from "~/lib/names";
import { normalizeEmail } from "~/lib/validation";

export type SignUpDraft = {
  firstName: string;
  lastName: string;
  location: string;
  countryCode: string;
  introduction: string;
};

/** Saves the form, replacing what the same email sent before, for a week. */
export async function saveSignUpDraft(
  sql: Db,
  draft: SignUpDraft & { email: string; referralNote: string | null },
): Promise<void> {
  await sql`
    insert into public.application_drafts (
      email, first_name, last_name, location, country_code, introduction, referral_note
    )
    values (
      ${draft.email}, ${draft.firstName}, ${draft.lastName}, ${draft.location}, ${draft.countryCode},
      ${draft.introduction}, ${draft.referralNote}
    )
    on conflict (email) do update
    set first_name = excluded.first_name,
        last_name = excluded.last_name,
        location = excluded.location,
        country_code = excluded.country_code,
        introduction = excluded.introduction,
        referral_note = excluded.referral_note,
        expires_at = now() + interval '7 days'
  `;
}

/**
 * The unexpired draft under a returning member's email, which prefills their welcome steps. It
 * reaches the profile only through those steps, which the signed-in member submits: the form takes
 * any email, so a draft may not be theirs.
 */
export async function getSignUpDraft(sql: Db, rawEmail: string | null): Promise<SignUpDraft | null> {
  const [draft] = await sql<SignUpDraft[]>`
    select first_name as "firstName",
           last_name as "lastName",
           location,
           country_code as "countryCode",
           introduction
    from public.application_drafts
    where email = ${normalizeEmail(rawEmail)} and expires_at > now()
  `;
  return draft ?? null;
}

export async function deleteSignUpDraft(sql: Db, rawEmail: string | null): Promise<void> {
  await sql`delete from public.application_drafts where email = ${normalizeEmail(rawEmail)}`;
}

/**
 * Turns the draft under a verified email into an application for review, with a pending profile, and
 * returns the applicant. Someone has one application: applying again updates it while it's waiting, and
 * leaves it be once it's reviewed. Null when there's no unexpired draft.
 */
export async function submitSignUpDraft(
  sql: Db,
  { userId, email }: { userId: string; email: string },
): Promise<{ name: string; email: string; wasWaiting: boolean } | null> {
  return sql.begin(async (tx) => {
    const [draft] = await tx<(SignUpDraft & { referralNote: string | null })[]>`
      delete from public.application_drafts
      where email = ${email} and expires_at > now()
      returning first_name as "firstName",
                last_name as "lastName",
                location,
                country_code as "countryCode",
                introduction,
                referral_note as "referralNote"
    `;
    if (!draft) return null;

    const name = fullName(draft);
    await tx`
      insert into public.profiles (
        id, email, first_name, last_name, display_name, location, country_code,
        introduction, status, profile_completed_at, introduction_completed_at
      )
      values (
        ${userId}, ${email}, ${draft.firstName}, ${draft.lastName}, ${name},
        ${draft.location}, ${draft.countryCode}, ${draft.introduction}, 'pending', now(), now()
      )
      on conflict (id) do update
      set first_name = excluded.first_name,
          last_name = excluded.last_name,
          display_name = excluded.display_name,
          location = excluded.location,
          country_code = excluded.country_code,
          introduction = excluded.introduction,
          updated_at = now()
    `;
    const [updated] = await tx<{ wasWaiting: boolean }[]>`
      insert into public.applications (
        profile_id, introduction, location, country_code, referral_note, status
      )
      values (
        ${userId}, ${draft.introduction}, ${draft.location}, ${draft.countryCode},
        ${draft.referralNote}, 'pending'
      )
      on conflict (profile_id) do update
      set introduction = excluded.introduction,
          location = excluded.location,
          country_code = excluded.country_code,
          referral_note = excluded.referral_note
      where public.applications.status = 'pending'
      -- xmax is 0 only on a row this statement added.
      returning xmax <> 0 as "wasWaiting"
    `;
    return { name, email, wasWaiting: updated?.wasWaiting ?? false };
  });
}
