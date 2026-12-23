import type { Db } from "~/lib/db.server";
import { DEFAULT_EMAIL_CHOICES, type EmailChoice } from "~/lib/email-choices";

/** What a member chooses on `/settings/account`. */
export type MemberPreferences = {
  showInDirectory: boolean;
  allowDirectMessages: boolean;
  showActivity: boolean;
  emailChoices: EmailChoice[];
};

const DEFAULTS: MemberPreferences = {
  showInDirectory: true,
  allowDirectMessages: true,
  showActivity: true,
  emailChoices: DEFAULT_EMAIL_CHOICES,
};

export async function getMemberPreferences(sql: Db, profileId: string): Promise<MemberPreferences> {
  const [saved] = await sql<MemberPreferences[]>`
    select show_in_directory as "showInDirectory",
           allow_direct_messages as "allowDirectMessages",
           show_activity as "showActivity",
           email_choices as "emailChoices"
    from public.member_preferences
    where profile_id = ${profileId}
  `;
  return saved ?? DEFAULTS;
}

export async function saveMemberPreferences(sql: Db, profileId: string, preferences: MemberPreferences): Promise<void> {
  const { showInDirectory, allowDirectMessages, showActivity, emailChoices } = preferences;
  await sql`
    insert into public.member_preferences (
      profile_id, show_in_directory, allow_direct_messages, show_activity, email_choices, updated_at
    )
    values (
      ${profileId}, ${showInDirectory}, ${allowDirectMessages}, ${showActivity}, ${emailChoices}::text[], now()
    )
    on conflict (profile_id) do update
    set show_in_directory = excluded.show_in_directory,
        allow_direct_messages = excluded.allow_direct_messages,
        show_activity = excluded.show_activity,
        email_choices = excluded.email_choices,
        updated_at = now()
  `;
}
