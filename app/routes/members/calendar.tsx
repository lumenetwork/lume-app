import { useEffect } from "react";
import { data, Link, useFetcher, useRevalidator } from "react-router";

import { CalendarSubscribe } from "~/components/calendar-subscribe";
import { ScheduleCalendar } from "~/components/schedule-calendar";
import { servicesContext } from "~/context";
import { addMonths, LAYOUTS, monthDays, parseDate, parseLayout, viewRange, type ScheduleLayout } from "~/lib/calendar";
import { getOrCreateCalendarToken, listCalendarEvents, resetCalendarToken } from "~/lib/events.server";
import { ZONE_COOKIE } from "~/lib/viewer-zone";
import { getViewerZone } from "~/lib/viewer-zone.server";
import { instantToZoned } from "~/lib/zoned-time";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/calendar";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Calendar" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const sql = services.db();
  const url = new URL(request.url);

  const { zone, source } = await getViewerZone(sql, viewerId, request.headers.get("Cookie"));
  const layout = parseLayout(url.searchParams.get("view"));
  const mine = url.searchParams.get("mine") === "1";
  const now = new Date();
  const today = instantToZoned(now, zone).date;
  const date = parseDate(url.searchParams.get("date")) ?? today;

  const range =
    layout === "list" ? { from: now, to: null } : viewRange(monthDays(date), zone);
  const [events, feedToken] = await Promise.all([
    listCalendarEvents(sql, viewerId, { ...range, mine, limit: layout === "list" ? 200 : 500 }),
    getOrCreateCalendarToken(sql, viewerId),
  ]);

  return { events, layout, mine, date, today, zone, zoneSource: source, feedToken, origin: url.origin };
}

/** Marks a background load of a neighbouring month; the server loader ignores it. */
const PREFETCH = "prefetch";
const PREFETCH_TTL_MS = 60_000;
type CalendarData = ReturnType<Route.ClientLoaderArgs["serverLoader"]>;
const prefetched = new Map<string, { data: CalendarData; at: number }>();

function calendarKey(url: URL) {
  const params = new URLSearchParams(url.search);
  params.delete(PREFETCH);
  params.sort();
  return params.toString();
}

/**
 * Makes the Monthly view's previous and next months open instantly: the page loads both in the
 * background (`usePrefetchMonths`), and a navigation to one takes its data from here. Each
 * prefetch is used once and only within a minute, so what's shown is never older than that.
 * Anything else loads from the server as usual.
 */
export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  const url = new URL(request.url);
  const key = calendarKey(url);
  if (url.searchParams.has(PREFETCH)) {
    const data = serverLoader();
    prefetched.set(key, { data, at: Date.now() });
    try {
      return await data;
    } catch {
      // A failed or redirected prefetch stays quiet; a navigation to that month loads for itself.
      // Nothing reads a prefetch fetcher's data.
      prefetched.delete(key);
      return null as never;
    }
  }
  const hit = prefetched.get(key);
  prefetched.delete(key);
  if (hit && Date.now() - hit.at < PREFETCH_TTL_MS) {
    try {
      return await hit.data;
    } catch {
      // Fall through to a fresh load.
    }
  }
  return serverLoader();
}

function usePrefetchMonths(hrefs: string[]) {
  const previous = useFetcher();
  const next = useFetcher();
  const [prevHref, nextHref] = hrefs;
  const { load: loadPrevious } = previous;
  const { load: loadNext } = next;
  useEffect(() => {
    const mark = (href: string) => `${href}${href.includes("?") ? "&" : "?"}${PREFETCH}=1`;
    if (prevHref) void loadPrevious(mark(prevHref));
    if (nextHref) void loadNext(mark(nextHref));
  }, [prevHref, nextHref, loadPrevious, loadNext]);
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const form = await request.formData();
  if (form.get("intent") === "rotate_feed") {
    await resetCalendarToken(services.db(), services.viewer!.userId);
    return { ok: true };
  }
  return data({ error: "Unknown action." }, { status: 400 });
}

/** Prefetched months carry the old feed links, so a reset drops them before the page reloads its data. */
export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  prefetched.clear();
  return serverAction();
}

function hrefWith(current: { layout: ScheduleLayout; date: string; mine: boolean }, change: Partial<typeof current>) {
  const next = { ...current, ...change };
  const params = new URLSearchParams();
  if (next.layout !== "list") params.set("view", next.layout);
  if (next.layout !== "list") params.set("date", next.date);
  if (next.mine) params.set("mine", "1");
  const query = params.toString();
  return query ? `/calendar?${query}` : "/calendar";
}

export default function CalendarPage({ loaderData }: Route.ComponentProps) {
  const { events, layout, mine, date, today, zone, zoneSource, feedToken, origin } = loaderData;
  const revalidator = useRevalidator();
  const state = { layout, date, mine };

  // Tell the server the browser's zone, so members who haven't picked one see their own times.
  useEffect(() => {
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!browserZone) return;
    const has = document.cookie.split(";").some((c) => c.trim() === `${ZONE_COOKIE}=${encodeURIComponent(browserZone)}`);
    if (has) return;
    document.cookie = `${ZONE_COOKIE}=${encodeURIComponent(browserZone)}; path=/; max-age=31536000; samesite=lax`;
    if (zoneSource !== "profile" && browserZone !== zone) {
      // Months prefetched before the cookie was set are in the old zone.
      prefetched.clear();
      void revalidator.revalidate();
    }
  }, [zone, zoneSource, revalidator]);

  const previousMonth = hrefWith(state, { date: addMonths(date, -1) });
  const nextMonth = hrefWith(state, { date: addMonths(date, 1) });
  usePrefetchMonths(layout === "month" ? [previousMonth, nextMonth] : []);

  const title =
    layout === "month"
      ? new Date(`${date.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" })
      : mine ? "My Schedule" : "Upcoming events";

  const tab = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-sm font-medium no-underline hover:no-underline ${active ? "border-accent bg-accent text-on-accent hover:text-on-accent" : "border-border-control text-ink hover:border-ink hover:text-ink"}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-heading-1">Calendar</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Times shown in {zone.replace(/_/g, " ")}.{" "}
            {zoneSource !== "profile" && <Link to="/settings/profile">Set your time zone</Link>}
          </p>
        </div>
        <Link to="/events/new" draggable={false} className="btn">
          Host an event
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Calendar view" className="flex flex-wrap gap-2">
          {LAYOUTS.map((l) => (
            <Link key={l.value} to={hrefWith(state, { layout: l.value })} className={tab(layout === l.value)} aria-current={layout === l.value ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Which events" className="flex flex-wrap gap-2">
          {([
            [false, "All events"],
            [true, "My Schedule"],
          ] as const).map(([value, label]) => (
            <Link key={label} to={hrefWith(state, { mine: value })} className={tab(mine === value)} aria-current={mine === value ? "true" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-heading-3 font-medium text-ink">{title}</h2>
        {layout !== "list" && (
          <div className="flex gap-2">
            <Link to={previousMonth} className={tab(false)} aria-label="Previous month">‹</Link>
            <Link to={hrefWith(state, { date: today })} className={`${tab(false)} today-stripes`}>Today</Link>
            <Link to={nextMonth} className={tab(false)} aria-label="Next month">›</Link>
          </div>
        )}
      </div>

      <ScheduleCalendar events={events} layout={layout} date={date} today={today} zone={zone} />

      <CalendarSubscribe origin={origin} token={feedToken} />
    </div>
  );
}
