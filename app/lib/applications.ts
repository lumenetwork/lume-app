import { z } from "zod";

export const REVIEW_NOTE_MAX = 1000;

export type ReviewDecision = "approved" | "declined";

export type ReviewInput = {
  applicationId: string;
  decision: ReviewDecision;
  note: string | null;
};

const reviewSchema = z.object({
  applicationId: z.uuid("Choose an application to review."),
  decision: z.enum(["approve", "decline"], { message: "Choose Approve or Decline." }),
  note: z
    .string()
    .trim()
    .max(REVIEW_NOTE_MAX, `Keep the note to ${REVIEW_NOTE_MAX} characters.`),
});

/** Parses the Approve/Decline form on `/admin/applications`. */
export function parseReviewForm(form: FormData): { ok: true; value: ReviewInput } | { ok: false; error: string } {
  const field = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value : "";
  };
  const parsed = reviewSchema.safeParse({
    applicationId: field("applicationId"),
    decision: field("decision"),
    note: field("note"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  return {
    ok: true,
    value: {
      applicationId: parsed.data.applicationId,
      decision: parsed.data.decision === "approve" ? "approved" : "declined",
      note: parsed.data.note || null,
    },
  };
}

/** The email telling an applicant they've been approved and where to sign in. */
export function approvalEmail(applicant: { firstName: string }, signInUrl: string) {
  const greeting = applicant.firstName ? `Hi ${applicant.firstName},` : "Hi,";
  return {
    subject: "Welcome to Lume Network",
    textBody: [
      greeting,
      "",
      "Your application to join Lume Network has been approved. Your membership is active, and your first year is complimentary.",
      "",
      `Sign in to get started: ${signInUrl}`,
      "",
      "Welcome aboard,",
      "Lume Network",
    ].join("\n"),
  };
}
