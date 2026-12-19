import { Link } from "react-router";

import { clockMinutes, monthGrid, type ScheduleLayout } from "~/lib/calendar";
import { categoryLabel } from "~/lib/events";
import type { CalendarEvent } from "~/lib/events.server";
import { instantToZoned } from "~/lib/zoned-time";

type Placed = { event: CalendarEvent; date: string; start: number; time: string };

/** Each event's start day and time in the viewer's zone. */
function place(events: CalendarEvent[], zone: string): Placed[] {
  return events.map((event) => {
    const start = instantToZoned(new Date(event.startsAt), zone);
    return { event, date: start.date, start: clockMinutes(start.time), time: start.time };
  });
}

function formatClock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const suffix = h! >= 12 ? "PM" : "AM";
  const hour = h! % 12 || 12;
  return m ? `${hour}:${String(m).padStart(2, "0")} ${suffix}` : `${hour} ${suffix}`;
}

function formatDay(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function EventBadges({ event }: { event: Pick<CalendarEvent, "status" | "isExternalCrosspost" | "viewerRsvp" | "viewerHosts"> }) {
  return (
    <>
      {event.status === "cancelled" && <span className="tag tag-neutral">Cancelled</span>}
      {event.isExternalCrosspost && (
        <span className="tag tag-highlight" title="Hosted elsewhere and cross-posted for Lume members">
          Cross-posted
        </span>
      )}
      {event.viewerHosts && <span className="tag">Hosting</span>}
      {!event.viewerHosts && event.viewerRsvp && <span className="bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-ink">Going</span>}
    </>
  );
}

function blockClass(event: CalendarEvent) {
  if (event.status === "cancelled") return "border-border-subtle bg-surface-alt text-ink-muted line-through";
  if (event.isExternalCrosspost) return "border-lume-yellow bg-highlight text-on-highlight";
  if (event.viewerRsvp || event.viewerHosts) return "border-accent bg-accent/15 text-ink";
  return "border-accent-tint bg-surface text-ink";
}

function ListView({ placed }: { placed: Placed[] }) {
  if (!placed.length) return <p className="bg-surface-alt p-6 text-ink-muted">No upcoming events here yet.</p>;
  const days = new Map<string, Placed[]>();
  for (const p of placed) days.set(p.date, [...(days.get(p.date) ?? []), p]);
  return (
    <div className="space-y-6">
      {[...days].map(([date, items]) => (
        <section key={date}>
          <h3 className="mb-2 text-subhead">{formatDay(date)}</h3>
          <ul className="divide-y divide-border-subtle bg-surface-alt">
            {items.map(({ event, time }) => (
              <li key={event.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3">
                <span className="w-20 shrink-0 text-sm font-medium text-ink">{formatClock(time)}</span>
                <span className="min-w-0 flex-1">
                  <Link to={`/events/${event.id}`} className={`font-semibold ${event.status === "cancelled" ? "line-through" : ""}`}>
                    {event.title}
                  </Link>
                  <span className="ml-2 inline-flex flex-wrap gap-1 align-middle"><EventBadges event={event} /></span>
                  <span className="block text-sm text-ink-muted">
                    {categoryLabel(event.category)} · {event.durationMinutes} min · hosted by {event.hostName}
                    {event.rsvpCount > 0 && ` · ${event.rsvpCount} going`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function MonthView({ placed, date, today }: { placed: Placed[]; date: string; today: string }) {
  const weeks = monthGrid(date);
  const byDay = new Map<string, Placed[]>();
  for (const p of placed) byDay.set(p.date, [...(byDay.get(p.date) ?? []), p]);
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    <div className="overflow-x-auto bg-surface-alt">
      <div className="grid min-w-[640px] grid-cols-7">
        {weekdays.map((d) => (
          <div key={d} className="border-b border-border-subtle py-2 text-center text-xs font-semibold text-ink-muted">{d}</div>
        ))}
        {weeks.flat().map(({ date: day, inMonth }) => {
          const items = (byDay.get(day) ?? []).sort((a, b) => a.start - b.start);
          return (
            <div
              key={day}
              aria-current={day === today ? "date" : undefined}
              className={`min-h-[104px] border-b border-l border-border-subtle p-1.5 ${inMonth ? "bg-surface" : "text-ink-muted"} ${day === today ? "today-stripes" : ""}`}
            >
              <div className={`mb-1 text-right text-xs ${day === today ? "font-bold text-accent" : ""}`}>{Number(day.slice(8))}</div>
              <ul className="space-y-1">
                {items.slice(0, 3).map(({ event, time }) => (
                  // White beneath each chip, so today's stripes don't show through translucent fills.
                  <li key={event.id} className="bg-surface">
                    <Link to={`/events/${event.id}`} className={`block truncate border px-1 py-0.5 text-[11px] no-underline ${blockClass(event)}`} title={event.title}>
                      {formatClock(time)} {event.title}
                    </Link>
                  </li>
                ))}
                {items.length > 3 && <li className="px-1 text-[11px] text-ink-muted">+{items.length - 3} more</li>}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The calendar's List and Monthly views (CAL-1), both drawn in the viewer's time zone. */
export function ScheduleCalendar({
  events,
  layout,
  date,
  today,
  zone,
}: {
  events: CalendarEvent[];
  layout: ScheduleLayout;
  date: string;
  today: string;
  zone: string;
}) {
  const placed = place(events, zone);
  if (layout === "month") return <MonthView placed={placed} date={date} today={today} />;
  return <ListView placed={placed} />;
}
