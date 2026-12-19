/**
 * Postmark message streams and member communication preferences.
 *
 * The streams are the IDs of the Postmark server's streams (docs/config-postmark.md):
 * - `outbound`, the server's default transactional stream: Supabase Auth's sign-in email and the
 *   app's account email, such as application replies, event changes and the Contact form.
 * - `notifications-stream`: activity email members can turn off, such as mentions and desires
 *   turning into events. Spam complaints here are the likeliest, so it's kept apart from sign-in.
 * - `broadcast`, the server's default broadcast stream: newsletters and Circle updates.
 */

export const POSTMARK_STREAMS = ["outbound", "notifications-stream", "broadcast"] as const;

export type PostmarkStream = (typeof POSTMARK_STREAMS)[number];

export function isPostmarkStream(value: unknown): value is PostmarkStream {
  return typeof value === "string" && (POSTMARK_STREAMS as readonly string[]).includes(value);
}

export const EMAIL_CHOICES = [
  {
    key: "rsvp_confirmation",
    stream: "notifications-stream" as const,
    label: "RSVP confirmations, with a calendar invitation",
    help: "When you RSVP to an event: its details, and an invitation for your calendar.",
  },
  {
    key: "direct_message",
    stream: "notifications-stream" as const,
    label: "Direct messages while away",
    help: "When another member sends you a 1:1 message and you haven't read it.",
  },
  {
    key: "mention",
    stream: "notifications-stream" as const,
    label: "Mentions and replies",
    help: "When someone mentions you or replies in a forum topic or Circle chat.",
  },
  {
    key: "desire_promoted",
    stream: "notifications-stream" as const,
    label: "Desires turning into Salons or Circles",
    help: "When a wish you +1'd becomes a scheduled Salon, event, or Circle.",
  },
  {
    key: "decision_review",
    stream: "notifications-stream" as const,
    label: "Decision review reminders",
    help: "For Circle Leads when a sociocratic decision reaches its review date.",
  },
  {
    key: "circle_update",
    stream: "broadcast" as const,
    label: "Circle updates and highlights",
    help: "Occasional updates from Circles you participate in.",
  },
  {
    key: "newsletter",
    stream: "broadcast" as const,
    label: "Lume Network newsletters",
    help: "Community newsletters, Salon invitations, and annual announcements.",
  },
] as const;

export type EmailChoice = (typeof EMAIL_CHOICES)[number]["key"];

export const DEFAULT_EMAIL_CHOICES: EmailChoice[] = EMAIL_CHOICES.map((c) => c.key);

/** Returns recognized choices in canonical order. */
export function readEmailChoices(values: unknown[]): EmailChoice[] {
  const picked = new Set(values.map(String));
  return EMAIL_CHOICES.map((c) => c.key).filter((key) => picked.has(key));
}

/** Filters out choices tied to a Postmark stream whose suppression fired. */
export function removeChoicesForStream(
  choices: readonly EmailChoice[],
  stream: PostmarkStream,
): EmailChoice[] {
  const suppressedKeys = new Set<string>(
    EMAIL_CHOICES.filter((c) => c.stream === stream).map((c) => c.key),
  );
  return choices.filter((key) => !suppressedKeys.has(key));
}
