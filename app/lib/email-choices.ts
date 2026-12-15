/**
 * Postmark message streams and member communication preferences.
 * Streams isolate suppression lists so newsletter opt-outs never block sign-in links.
 */

export const POSTMARK_STREAMS = [
  "sign-in",
  "account-events",
  "notifications",
  "broadcasts",
] as const;

export type PostmarkStream = (typeof POSTMARK_STREAMS)[number];

export function isPostmarkStream(value: unknown): value is PostmarkStream {
  return typeof value === "string" && (POSTMARK_STREAMS as readonly string[]).includes(value);
}

export const EMAIL_CHOICES = [
  {
    key: "direct_message",
    stream: "notifications" as const,
    label: "Direct messages while away",
    help: "When another member sends you a 1:1 message and you haven't read it.",
  },
  {
    key: "mention",
    stream: "notifications" as const,
    label: "Mentions and replies",
    help: "When someone mentions you or replies in a forum topic or Circle chat.",
  },
  {
    key: "desire_promoted",
    stream: "notifications" as const,
    label: "Desires turning into Salons or Circles",
    help: "When a wish you +1'd becomes a scheduled Salon, event, or Circle.",
  },
  {
    key: "decision_review",
    stream: "notifications" as const,
    label: "Decision review reminders",
    help: "For Circle Leads when a sociocratic decision reaches its review date.",
  },
  {
    key: "circle_update",
    stream: "broadcasts" as const,
    label: "Circle updates and highlights",
    help: "Occasional updates from Circles you participate in.",
  },
  {
    key: "newsletter",
    stream: "broadcasts" as const,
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
