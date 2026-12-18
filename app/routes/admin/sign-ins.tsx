import { Form, Link } from "react-router";

import { servicesContext } from "~/context";
import { AUTH_EVENTS_PAGE_SIZE, listAuthEvents, type AuthEventRow } from "~/lib/auth-events.server";
import { requireAdmin } from "~/middleware/services.server";
import type { Route } from "./+types/sign-ins";

export const middleware: Route.MiddlewareFunction[] = [requireAdmin];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Sign-in activity" }];
}

const KIND_LABEL: Record<AuthEventRow["kind"], string> = {
  link_requested: "Sign-in email",
  sign_in: "Sign-in",
  claim: "Archive claim",
  claim_link: "Visit to a /claim link",
};

const METHOD_LABEL: Record<NonNullable<AuthEventRow["method"]>, string> = {
  email_link: "by email link",
  email_code: "by 6-digit code",
  google: "with Google",
  pkce: "by code exchange, provider unknown",
};

/** Formats in the Admin's own time zone, or UTC if they have none or it isn't one Intl knows. */
function timeFormatter(zone: string | null): { format: (date: Date) => string; zone: string } {
  const options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  };
  try {
    if (zone) {
      const formatter = new Intl.DateTimeFormat("en-US", { ...options, timeZone: zone });
      return { format: (date) => formatter.format(date), zone };
    }
  } catch {
    // An unknown zone falls back to UTC.
  }
  const formatter = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
  return { format: (date) => formatter.format(date), zone: "UTC" };
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const sql = services.db();
  const params = new URL(request.url).searchParams;
  const requested = Number(params.get("page") ?? "1");
  const page = Number.isInteger(requested) && requested >= 1 ? requested : 1;
  const email = (params.get("email") ?? "").trim();
  const failedOnly = params.get("failed") === "1";

  const [{ events, total }, [viewer]] = await Promise.all([
    listAuthEvents(sql, page, { email, failedOnly }),
    sql<{ timeZone: string | null }[]>`
      select time_zone as "timeZone" from public.profiles where id = ${services.viewer!.userId}
    `,
  ]);
  const time = timeFormatter(viewer?.timeZone ?? null);

  return {
    page,
    pageCount: Math.max(1, Math.ceil(total / AUTH_EVENTS_PAGE_SIZE)),
    total,
    filter: { email, failedOnly },
    zone: time.zone,
    events: events.map(({ createdAt, ...event }) => ({ ...event, when: time.format(new Date(createdAt)) })),
  };
}

/** This page's address for `page` with the filter applied. */
function pageHref(page: number, filter: { email: string; failedOnly: boolean }): string {
  const params = new URLSearchParams();
  if (filter.email) params.set("email", filter.email);
  if (filter.failedOnly) params.set("failed", "1");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/sign-ins?${query}` : "/admin/sign-ins";
}

function PageLinks({
  page,
  pageCount,
  filter,
}: {
  page: number;
  pageCount: number;
  filter: { email: string; failedOnly: boolean };
}) {
  if (pageCount <= 1 && page === 1) return null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      {page > 1 && (
        <Link to={pageHref(Math.min(page - 1, pageCount), filter)} className="link">
          ← Newer
        </Link>
      )}
      <span className="text-ink-muted">
        Page {page} of {pageCount}
      </span>
      {page < pageCount && (
        <Link to={pageHref(page + 1, filter)} className="link">
          Older →
        </Link>
      )}
    </nav>
  );
}

export default function AdminSignIns({ loaderData }: Route.ComponentProps) {
  const { events, page, pageCount, total, filter, zone } = loaderData;
  const filtered = Boolean(filter.email) || filter.failedOnly;

  return (
    <div className="space-y-8">
      <section className="bg-surface-alt p-6">
        <h1 className="text-heading-1">Sign-in activity</h1>
        <p className="mt-2 text-sm text-ink">
          Every sign-in email sent or refused, each sign-in by link, code or Google, each archive
          claim and each visit to a /claim link, newest first. Times are in {zone}.
        </p>
      </section>

      <section className="space-y-4 bg-surface-alt p-6">
        {/* A key per filter, so going back to an earlier one shows its own values. */}
        <Form
          method="get"
          key={`${filter.email}|${filter.failedOnly}`}
          className="flex flex-wrap items-end gap-x-5 gap-y-3"
        >
          <div>
            <label htmlFor="filter-email" className="field-label">
              Email contains
            </label>
            <input
              id="filter-email"
              name="email"
              type="search"
              defaultValue={filter.email}
              className="field py-1.5 text-[14px]"
            />
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm text-ink">
            <input type="checkbox" name="failed" value="1" defaultChecked={filter.failedOnly} />
            Failed only
          </label>
          <button type="submit" className="btn btn-sm">
            Filter
          </button>
          {filtered && (
            <Link to="/admin/sign-ins" className="link pb-2 text-sm">
              Clear
            </Link>
          )}
        </Form>

        <p className="text-sm text-ink-muted">
          {total} {total === 1 ? "event" : "events"}
          {filtered ? " match" : " in all"}.
        </p>
        <PageLinks page={page} pageCount={pageCount} filter={filter} />
        {events.length === 0 ? (
          <p className="text-sm text-ink-muted">
            {page > 1 ? (
              <>
                No events on this page.{" "}
                <Link to={pageHref(1, filter)} className="link">
                  Go to the newest
                </Link>
              </>
            ) : filtered ? (
              "Nothing matches."
            ) : (
              "Nothing recorded yet."
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-ink-muted">
                <tr className="border-b border-border-subtle">
                  <th scope="col" className="py-2 pr-4 font-medium">When</th>
                  <th scope="col" className="py-2 pr-4 font-medium">What</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Outcome</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Email</th>
                  <th scope="col" className="py-2 pr-4 font-medium">Member</th>
                  <th scope="col" className="py-2 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="text-ink">
                {events.map((e) => (
                  <tr key={e.id} className="border-b border-border-subtle align-top">
                    <td className="py-2 pr-4 whitespace-nowrap">{e.when}</td>
                    <td className="py-2 pr-4">
                      {KIND_LABEL[e.kind]}
                      {e.method ? ` ${METHOD_LABEL[e.method]}` : ""}
                    </td>
                    <td className="py-2 pr-4">
                      <span className={e.outcome === "failed" ? "tag tag-highlight" : "tag tag-neutral"}>
                        {e.outcome === "failed" ? "Failed" : "Succeeded"}
                      </span>
                    </td>
                    <td className="py-2 pr-4 break-all">{e.email ?? "—"}</td>
                    <td className="py-2 pr-4">
                      {!e.member ? (
                        "—"
                      ) : e.member.active ? (
                        <Link to={`/members/${e.member.id}`} className="link">
                          {e.member.displayName}
                        </Link>
                      ) : (
                        e.member.displayName
                      )}
                    </td>
                    <td className="py-2 font-mono text-[13px] break-all text-ink-muted">{e.detail ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PageLinks page={page} pageCount={pageCount} filter={filter} />
      </section>
    </div>
  );
}
