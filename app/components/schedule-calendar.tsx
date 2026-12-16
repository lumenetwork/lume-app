import { Link } from "react-router";

import {
  clockMinutes,
  hourRange,
  layoutDayCapped,
  monthGrid,
  threeDays,
  type ScheduleLayout,
} from "~/lib/calendar";
import { categoryLabel } from "~/lib/events";
import type { CalendarEvent } from "~/lib/events.server";
import { instantToZoned } from "~/lib/zoned-time";

type Placed = { event: CalendarEvent; date: string; start: number; end: number; time: string };

/** Each event's day and minutes in the viewer's zone. An event running past midnight is drawn to the end of its first day. */
function place(events: CalendarEvent[], zone: string): Placed[] {
  return events.map((event) => {
    const startsAt = new Date(event.startsAt);
    const start = instantToZoned(startsAt, zone);
    const end = instantToZoned(new Date(startsAt.getTime() + event.durationMinutes * 60_000), zone);
    const startMin = clockMinutes(start.time);
    const endMin = end.date === start.date ? clockMinutes(end.time) : 1440;
    return { event, date: start.date, start: startMin, end: Math.max(endMin, startMin + 15), time: start.time };
  });
}

function formatClock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const suffix = h! >= 12 ? "PM" : "AM";
  const hour = h! % 12 || 12;
  return m ? `${hour}:${String(m).padStart(2, "0")} ${suffix}` : `${hour} ${suffix}`;
}

function formatDay(date: string, style: "long" | "short" = "long"): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: style === "long" ? "long" : "short",
    month: style === "long" ? "long" : "short",
    day: "numeric",
  });
}

export function EventBadges({ event }: { event: Pick<CalendarEvent, "status" | "isExternalCrosspost" | "viewerRsvp" | "viewerHosts"> }) {
  return (
    <>
      {event.status === "cancelled" && <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">Cancelled</span>}
      {event.isExternalCrosspost && (
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900" title="Hosted elsewhere and cross-posted for Lume members">
          Cross-posted
        </span>
      )}
      {event.viewerHosts && <span className="rounded bg-brand-dark px-1.5 py-0.5 text-[11px] font-semibold text-white">Hosting</span>}
      {!event.viewerHosts && event.viewerRsvp && <span className="rounded bg-brand/15 px-1.5 py-0.5 text-[11px] font-semibold text-brand-dark">Going</span>}
    </>
  );
}

function blockClass(event: CalendarEvent) {
  if (event.status === "cancelled") return "border-red-300 bg-red-50 text-red-900 line-through";
  if (event.isExternalCrosspost) return "border-amber-300 bg-amber-50 text-amber-950";
  if (event.viewerRsvp || event.viewerHosts) return "border-brand bg-brand/15 text-brand-dark";
  return "border-brand-light bg-white text-ink";
}

function ListView({ placed }: { placed: Placed[] }) {
  if (!placed.length) return <p className="rounded-md border border-[#e3e3e3] bg-white p-6 text-muted">No upcoming events here yet.</p>;
  const days = new Map<string, Placed[]>();
  for (const p of placed) days.set(p.date, [...(days.get(p.date) ?? []), p]);
  return (
    <div className="space-y-6">
      {[...days].map(([date, items]) => (
        <section key={date}>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{formatDay(date)}</h3>
          <ul className="divide-y divide-[#eee] rounded-md border border-[#e3e3e3] bg-white">
            {items.map(({ event, time }) => (
              <li key={event.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3">
                <span className="w-20 shrink-0 text-sm font-medium text-ink">{formatClock(time)}</span>
                <span className="min-w-0 flex-1">
                  <Link to={`/events/${event.id}`} className={`font-semibold ${event.status === "cancelled" ? "line-through" : ""}`}>
                    {event.title}
                  </Link>
                  <span className="ml-2 inline-flex flex-wrap gap-1 align-middle"><EventBadges event={event} /></span>
                  <span className="block text-sm text-muted">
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

const HOUR_PX = 48;

function ThreeDayView({ placed, date, today }: { placed: Placed[]; date: string; today: string }) {
  const days = threeDays(date);
  const perDay = days.map((day) =>
    layoutDayCapped(
      placed.filter((p) => p.date === day).map((p) => ({ item: p.event, start: p.start, end: p.end })),
      3,
    ),
  );
  const { first, last } = hourRange(perDay.flatMap((d) => [...d.blocks, ...d.overflows]));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const top = (minutes: number) => ((minutes - first * 60) / 60) * HOUR_PX;

  return (
    <div className="overflow-x-auto rounded-md border border-[#e3e3e3] bg-white">
      <div className="grid min-w-[640px]" style={{ gridTemplateColumns: "56px repeat(3, 1fr)" }}>
        <div />
        {days.map((day) => (
          <div key={day} className={`border-b border-l border-[#eee] px-2 py-2 text-center text-sm font-semibold ${day === today ? "text-brand" : "text-ink"}`}>
            {formatDay(day, "short")}
          </div>
        ))}
        <div className="relative" style={{ height: hours.length * HOUR_PX }}>
          {hours.map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-muted" style={{ top: top(h * 60) }}>
              {h === first ? "" : formatClock(`${String(h).padStart(2, "0")}:00`)}
            </span>
          ))}
        </div>
        {perDay.map(({ blocks, overflows }, i) => (
          <div key={days[i]} className="relative border-l border-[#eee]" style={{ height: hours.length * HOUR_PX }}>
            {hours.map((h) => (
              <div key={h} className="absolute inset-x-0 border-t border-[#f1f1f1]" style={{ top: top(h * 60) }} />
            ))}
            {blocks.map((block) => (
              <Link
                key={block.item.id}
                to={`/events/${block.item.id}`}
                className={`absolute overflow-hidden rounded border px-1.5 py-1 text-xs no-underline ${blockClass(block.item)}`}
                style={{
                  top: top(block.start),
                  height: Math.max(top(block.end) - top(block.start) - 2, 18),
                  left: `calc(${(block.lane / block.lanes) * 100}% + 2px)`,
                  width: `calc(${100 / block.lanes}% - 4px)`,
                }}
              >
                <span className="block font-semibold">{block.item.title}</span>
                {block.item.isExternalCrosspost && <span className="block text-[10px] uppercase">Cross-posted</span>}
              </Link>
            ))}
            {overflows.map((overflow) => (
              <span
                key={`${overflow.start}-${overflow.lane}`}
                className="absolute rounded border border-[#ccc] bg-mist px-1.5 py-1 text-xs text-ink"
                style={{
                  top: top(overflow.start),
                  height: Math.max(top(overflow.end) - top(overflow.start) - 2, 18),
                  left: `calc(${(overflow.lane / overflow.lanes) * 100}% + 2px)`,
                  width: `calc(${100 / overflow.lanes}% - 4px)`,
                }}
                title={overflow.items.map((e) => e.title).join(", ")}
              >
                +{overflow.items.length} more
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function MonthView({ placed, date, today }: { placed: Placed[]; date: string; today: string }) {
  const weeks = monthGrid(date);
  const byDay = new Map<string, Placed[]>();
  for (const p of placed) byDay.set(p.date, [...(byDay.get(p.date) ?? []), p]);
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    <div className="overflow-x-auto rounded-md border border-[#e3e3e3] bg-white">
      <div className="grid min-w-[640px] grid-cols-7">
        {weekdays.map((d) => (
          <div key={d} className="border-b border-[#eee] py-2 text-center text-xs font-semibold uppercase text-muted">{d}</div>
        ))}
        {weeks.flat().map(({ date: day, inMonth }) => {
          const items = (byDay.get(day) ?? []).sort((a, b) => a.start - b.start);
          return (
            <div key={day} className={`min-h-[104px] border-b border-l border-[#eee] p-1.5 ${inMonth ? "" : "bg-[#fafafa] text-muted"}`}>
              <div className={`mb-1 text-right text-xs ${day === today ? "font-bold text-brand" : ""}`}>{Number(day.slice(8))}</div>
              <ul className="space-y-1">
                {items.slice(0, 3).map(({ event, time }) => (
                  <li key={event.id}>
                    <Link to={`/events/${event.id}`} className={`block truncate rounded border px-1 py-0.5 text-[11px] no-underline ${blockClass(event)}`} title={event.title}>
                      {formatClock(time)} {event.title}
                    </Link>
                  </li>
                ))}
                {items.length > 3 && <li className="px-1 text-[11px] text-muted">+{items.length - 3} more</li>}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The calendar's List, 3 Day and Monthly views (CAL-1), all drawn in the viewer's time zone. */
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
  if (layout === "3day") return <ThreeDayView placed={placed} date={date} today={today} />;
  if (layout === "month") return <MonthView placed={placed} date={date} today={today} />;
  return <ListView placed={placed} />;
}
