/** Connection strength scale (1–4), stroke widths, and mutation parsing for Directory & Network Map. */

export const CONNECTION_STRENGTHS = [
  { value: 1, label: "Met once or twice / peripheral", shortLabel: "Met once or twice", stroke: 1.5 },
  { value: 2, label: "Connect a few times a year", shortLabel: "A few times a year", stroke: 2.5 },
  { value: 3, label: "Collaborate or talk monthly", shortLabel: "Monthly collaborator", stroke: 4 },
  { value: 4, label: "Close ongoing collaborator / peer", shortLabel: "Close collaborator", stroke: 6 },
] as const;

export const CONNECTION_REASON_MAX = 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeConnectionReason(input: unknown): string {
  return String(input ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, CONNECTION_REASON_MAX);
}

export function connectionStroke(strength: number): number {
  return CONNECTION_STRENGTHS.find((s) => s.value === strength)?.stroke ?? 2;
}

export type ParsedConnectionMutation =
  | { action: "save"; targetProfileId: string; strength: 1 | 2 | 3 | 4; reason: string }
  | { action: "delete"; targetProfileId: string };

export function parseConnectionMutationForm(
  form: FormData,
): { ok: true; value: ParsedConnectionMutation } | { ok: false; error: string } {
  const intent = String(form.get("intent") ?? "").trim();
  const targetProfileId = String(form.get("targetProfileId") ?? "").trim();
  if (!UUID_RE.test(targetProfileId)) {
    return { ok: false, error: "Choose a valid active member." };
  }

  if (intent === "delete_connection") {
    return { ok: true, value: { action: "delete", targetProfileId } };
  }

  if (intent !== "save_connection") {
    return { ok: false, error: "Unknown connection action." };
  }

  const strengthNum = Number(form.get("strength"));
  if (!Number.isInteger(strengthNum) || strengthNum < 1 || strengthNum > 4) {
    return { ok: false, error: "Select a connection depth between 1 and 4." };
  }

  return {
    ok: true,
    value: {
      action: "save",
      targetProfileId,
      strength: strengthNum as 1 | 2 | 3 | 4,
      reason: normalizeConnectionReason(form.get("reason")),
    },
  };
}
