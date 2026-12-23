/**
 * Addresses Postmark has stopped sending to: after a bounce, a spam complaint or an unsubscribe. It
 * reports each to `/webhooks/postmark/suppressions`.
 */
import { z } from "zod";

import type { Db } from "~/lib/db.server";
import { type EmailChoice, isPostmarkStream, type PostmarkStream, removeChoicesForStream } from "~/lib/email-choices";
import { normalizeEmail } from "~/lib/validation";

const subscriptionChangeSchema = z.object({
  RecordType: z.literal("SubscriptionChange"),
  MessageStream: z.string().min(1),
  Recipient: z.string().min(1),
  SuppressSending: z.boolean(),
  SuppressionReason: z.string().optional(),
  Origin: z.string().optional(),
  ChangedAt: z.string().optional(),
});

export type ParsedSuppressionEvent = {
  email: string;
  stream: PostmarkStream;
  suppressSending: boolean;
  reason: string;
  origin: string | null;
  changedAt: Date;
};

export function parseSubscriptionChangePayload(
  payload: unknown,
): { ok: true; event: ParsedSuppressionEvent } | { ok: false; error: string } {
  const parsed = subscriptionChangeSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: "Invalid SubscriptionChange payload." };
  }
  const email = normalizeEmail(parsed.data.Recipient);
  if (!email) return { ok: false, error: "Invalid recipient email." };

  const stream = parsed.data.MessageStream;
  if (!isPostmarkStream(stream)) return { ok: false, error: "Unknown MessageStream." };

  const parsedDate = parsed.data.ChangedAt ? new Date(parsed.data.ChangedAt) : new Date();
  const changedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  return {
    ok: true,
    event: {
      email,
      stream,
      suppressSending: parsed.data.SuppressSending,
      reason: parsed.data.SuppressionReason?.trim() || "ManualSuppression",
      origin: parsed.data.Origin?.trim() || null,
      changedAt,
    },
  };
}

/** Stops or resumes email to an address on one stream, as Postmark reports it. */
export async function applySuppressionEvent(sql: Db, event: ParsedSuppressionEvent): Promise<void> {
  if (event.suppressSending) {
    await sql`
      insert into public.email_suppressions (email, stream, reason, origin, suppressed_at)
      values (${event.email}, ${event.stream}, ${event.reason}, ${event.origin}, ${event.changedAt})
      on conflict (email, stream) do update
      set reason = excluded.reason,
          origin = excluded.origin,
          suppressed_at = excluded.suppressed_at
    `;

    // Their settings page shows the matching choices turned off too. Account email isn't a choice.
    const [member] = await sql<{ profileId: string; emailChoices: EmailChoice[] }[]>`
      select mp.profile_id as "profileId", mp.email_choices as "emailChoices"
      from public.member_preferences mp
      join public.profiles p on p.id = mp.profile_id
      where p.email = ${event.email}
    `;
    if (member) {
      await sql`
        update public.member_preferences
        set email_choices = ${removeChoicesForStream(member.emailChoices, event.stream)}::text[], updated_at = now()
        where profile_id = ${member.profileId}
      `;
    }
  } else {
    await sql`
      delete from public.email_suppressions
      where email = ${event.email} and stream = ${event.stream}
    `;
  }
}
