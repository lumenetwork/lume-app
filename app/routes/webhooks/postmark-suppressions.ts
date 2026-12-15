import { z } from "zod";

import { servicesContext } from "~/context";
import type { Db } from "~/lib/db.server";
import {
  EMAIL_CHOICES,
  isPostmarkStream,
  type PostmarkStream,
  removeChoicesForStream,
} from "~/lib/email-choices";
import { verifyWebhookBasicAuth } from "~/lib/postmark.server";
import { normalizeEmail } from "~/lib/validation";
import type { Route } from "./+types/postmark-suppressions";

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

export function mapPostmarkStream(raw: string): PostmarkStream | null {
  if (raw === "outbound") return "sign-in";
  return isPostmarkStream(raw) ? raw : null;
}

export function parseSubscriptionChangePayload(
  payload: unknown,
): { ok: true; event: ParsedSuppressionEvent } | { ok: false; error: string } {
  const parsed = subscriptionChangeSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: "Invalid SubscriptionChange payload." };
  }
  const email = normalizeEmail(parsed.data.Recipient);
  if (!email) return { ok: false, error: "Invalid recipient email." };

  const stream = mapPostmarkStream(parsed.data.MessageStream);
  if (!stream) return { ok: false, error: "Unknown MessageStream." };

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

    // Sync opt-out to matching member preferences for opt-in streams.
    if (event.stream === "notifications" || event.stream === "broadcasts") {
      const removed = EMAIL_CHOICES.filter((c) => c.stream === event.stream).map((c) => c.key);
      const [pref] = await sql<{ profile_id: string; email_choices: string[] }[]>`
        select mp.profile_id, mp.email_choices
        from public.member_preferences mp
        join public.profiles p on p.id = mp.profile_id
        where p.email = ${event.email}
        limit 1
      `;
      if (pref && removed.length > 0) {
        const nextChoices = removeChoicesForStream(
          pref.email_choices as (typeof EMAIL_CHOICES)[number]["key"][],
          event.stream,
        );
        await sql`
          update public.member_preferences
          set email_choices = ${nextChoices}::text[],
              updated_at = now()
          where profile_id = ${pref.profile_id}
        `;
      }
    }
  } else {
    await sql`
      delete from public.email_suppressions
      where email = ${event.email} and stream = ${event.stream}
    `;
  }
}

export function loader() {
  return new Response("Method not allowed", { status: 405 });
}

export async function action({ request, context }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const services = context.get(servicesContext);
  const expectedAuth = services.settings.postmarkWebhookAuth;
  if (!expectedAuth) {
    return new Response("Webhook not configured", { status: 503 });
  }

  const authorized = await verifyWebhookBasicAuth(
    request.headers.get("Authorization"),
    expectedAuth,
  );
  if (!authorized) {
    return new Response("Unauthorized", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Postmark Webhook"' },
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const parsed = parseSubscriptionChangePayload(body);
  if (!parsed.ok) {
    return new Response(parsed.error, { status: 400 });
  }

  await applySuppressionEvent(services.db(), parsed.event);
  return Response.json({ ok: true });
}
