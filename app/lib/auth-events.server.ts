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

export const AUTH_EVENTS_PAGE_SIZE = 50;

export type AuthEventRow = {
  id: string;
  kind: AuthEvent["kind"];
  method: AuthEvent["method"] | null;
  outcome: AuthEvent["outcome"];
  email: string | null;
  detail: string | null;
  createdAt: Date;
  /** The member the event names, while their account exists. */
  member: { id: string; displayName: string; active: boolean } | null;
};

export type AuthEventFilter = {
  /** Part of an email address, in any case. */
  email?: string;
  failedOnly?: boolean;
};

/**
 * One page of `auth_events`, newest first, with the total matching `filter`, for
 * `/admin/sign-ins`. A page past the end comes back empty.
 */
export async function listAuthEvents(
  sql: Db,
  page: number,
  filter: AuthEventFilter = {},
  pageSize = AUTH_EVENTS_PAGE_SIZE,
): Promise<{ events: AuthEventRow[]; total: number }> {
  const search = filter.email?.trim().toLowerCase();
  // `like` treats `%`, `_` and `\` as wildcards or escapes; a search means them literally.
  const pattern = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : null;
  const where = sql`
    where (${pattern}::text is null or e.email like ${pattern})
      and (${Boolean(filter.failedOnly)} = false or e.outcome = 'failed')
  `;

  const [rows, [count]] = await Promise.all([
    sql<(Omit<AuthEventRow, "member"> & {
      memberId: string | null;
      memberName: string | null;
      memberStatus: string | null;
    })[]>`
      select e.id,
             e.kind,
             e.method,
             e.outcome,
             e.email,
             e.detail,
             e.created_at as "createdAt",
             p.id as "memberId",
             p.display_name as "memberName",
             p.status as "memberStatus"
      from public.auth_events e
      left join public.profiles p on p.id = e.user_id
      ${where}
      order by e.created_at desc, e.id desc
      limit ${pageSize} offset ${(page - 1) * pageSize}
    `,
    sql<{ total: number }[]>`select count(*)::int as total from public.auth_events e ${where}`,
  ]);
  return {
    total: count!.total,
    events: rows.map(({ memberId, memberName, memberStatus, ...row }) => ({
      ...row,
      member: memberId
        ? { id: memberId, displayName: memberName || row.email || "", active: memberStatus === "active" }
        : null,
    })),
  };
}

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
