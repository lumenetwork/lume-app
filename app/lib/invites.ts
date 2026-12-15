import { z } from "zod";

// 32 unambiguous characters (omits I, O, 0, 1) so `byte & 31` has zero modulo bias.
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 10;
export const INVITE_LIFETIME_DAYS = 30;
export const MAX_ACTIVE_INVITES_PER_USER = 50;

export type InviteStatus = "active" | "redeemed" | "revoked" | "expired";

export function generateInviteCode(
  randomBytes: (len: number) => Uint8Array = (len) => crypto.getRandomValues(new Uint8Array(len)),
): string {
  const bytes = randomBytes(INVITE_CODE_LENGTH);
  let out = "";
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
    out += CODE_ALPHABET[bytes[i]! & 31];
  }
  return out;
}

export function normalizeInviteCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.length !== INVITE_CODE_LENGTH) return null;
  for (const ch of cleaned) {
    if (!CODE_ALPHABET.includes(ch)) return null;
  }
  return cleaned;
}

export function deriveInviteStatus(
  row: { redeemedAt: Date | null; revokedAt: Date | null; expiresAt: Date },
  now = new Date(),
): InviteStatus {
  if (row.redeemedAt) return "redeemed";
  if (row.revokedAt) return "revoked";
  if (row.expiresAt.getTime() <= now.getTime()) return "expired";
  return "active";
}

const createInviteSchema = z.object({
  note: z.string().trim().min(3, "Include a brief welcome note (at least 3 characters).").max(500, "Keep the note under 500 characters."),
  inviterStrength: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? Number(v) : null))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 4), "Strength must be between 1 and 4."),
});

export function parseCreateInviteForm(form: FormData):
  | { ok: true; value: { note: string; inviterStrength: 1 | 2 | 3 | 4 | null } }
  | { ok: false; error: string } {
  const parsed = createInviteSchema.safeParse({
    note: typeof form.get("note") === "string" ? form.get("note") : "",
    inviterStrength: typeof form.get("inviterStrength") === "string" ? form.get("inviterStrength") : "",
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check your invite details." };
  }
  return {
    ok: true,
    value: {
      note: parsed.data.note,
      inviterStrength: parsed.data.inviterStrength as 1 | 2 | 3 | 4 | null,
    },
  };
}
