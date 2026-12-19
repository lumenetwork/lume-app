import type { Db } from "~/lib/db.server";
import type { EmailChoice, PostmarkStream } from "~/lib/email-choices";
import type { PostmarkMessage, SendEmailResult } from "~/lib/postmark.server";

type SendEmail = (message: Omit<PostmarkMessage, "from"> & { from?: string }) => Promise<SendEmailResult>;

/**
 * Emails each deliverable member among `profileIds` (see `deliverableRecipients`), one message
 * each, and returns how many sends succeeded. A failed send doesn't stop the others.
 */
export async function emailMembers(
  sql: Db,
  sendEmail: SendEmail,
  profileIds: readonly string[],
  options: { stream: PostmarkStream; choice?: EmailChoice; tag: string },
  message: (recipient: EmailRecipient) => Pick<PostmarkMessage, "subject" | "textBody" | "htmlBody" | "attachments">,
): Promise<number> {
  const recipients = await deliverableRecipients(sql, profileIds, options);
  let sent = 0;
  for (const recipient of recipients) {
    const result = await sendEmail({ to: recipient.email, stream: options.stream, tag: options.tag, ...message(recipient) });
    if (result.ok) sent++;
  }
  return sent;
}

export type EmailRecipient = { profileId: string; email: string; name: string; firstName: string };

/**
 * The active members among `profileIds` who can be emailed on `stream`: not suppressed on it and,
 * when `choice` is given, still opted in to that kind of email in their preferences.
 */
export async function deliverableRecipients(
  sql: Db,
  profileIds: readonly string[],
  options: { stream: PostmarkStream; choice?: EmailChoice },
): Promise<EmailRecipient[]> {
  const ids = [...new Set(profileIds)];
  if (!ids.length) return [];
  const choice = options.choice ?? null;
  return sql<EmailRecipient[]>`
    select p.id as "profileId",
           p.email,
           p.first_name as "firstName",
           coalesce(nullif(p.display_name, ''), nullif(btrim(p.first_name || ' ' || p.last_name), ''), 'Lume member') as name
    from public.profiles p
    left join public.member_preferences mp on mp.profile_id = p.id
    where p.id = any(${ids}::uuid[])
      and p.status = 'active'
      and (${choice}::text is null or coalesce(${choice}::text = any(mp.email_choices), true))
      and not exists (
        select 1 from public.email_suppressions s
        where s.email = p.email and s.stream = ${options.stream}
      )
  `;
}
