import type { Db } from "~/lib/db.server";

export type AuthEvent = {
  kind: "link_requested" | "sign_in" | "claim" | "claim_link";
  /** Set for `sign_in` only. */
  method?: "email_link" | "email_code" | "google" | "pkce";
  outcome: "succeeded" | "failed";
  email?: string | null;
  userId?: string | null;
  /** Why it failed: Supabase Auth's error code, or the app's own reason. Never member data. */
  detail?: string | null;
};

export type RecordAuthEvent = (event: AuthEvent) => Promise<void>;

/** The detail to record for a Supabase Auth error: its code, else its HTTP status. */
export function authErrorDetail(error: { code?: string; status?: number } | null | undefined): string | null {
  if (!error) return null;
  return error.code ?? (error.status ? `status_${error.status}` : "unknown");
}

/**
 * Records an attempt in `auth_events`. Recording never breaks sign-in: a failed insert is logged
 * and dropped. It runs in its own transaction, which inside a request's transaction is a
 * savepoint, so a failed insert doesn't abort the request's other queries.
 */
export function authEventRecorder(db: () => Db): RecordAuthEvent {
  return async (event) => {
    try {
      await db().begin(async (tx) => {
        await tx`
          insert into public.auth_events (kind, method, outcome, email, user_id, detail)
          values (
            ${event.kind}, ${event.method ?? null}, ${event.outcome}, ${event.email?.toLowerCase() ?? null},
            ${event.userId ?? null}, ${event.detail ?? null}
          )
        `;
      });
    } catch (error) {
      console.error({ authEvent: "record failed", kind: event.kind, outcome: event.outcome, error: String(error) });
    }
  };
}
