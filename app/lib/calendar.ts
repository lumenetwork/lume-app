/**
 * Date arithmetic for the calendar's Monthly view (CAL-1). Dates are calendar days as "YYYY-MM-DD"
 * strings in the viewer's zone; only `viewRange` turns them into instants.
 */
import { zonedToInstant } from "~/lib/zoned-time";

export type ScheduleLayout = "list" | "month";

export const LAYOUTS: { value: ScheduleLayout; label: string }[] = [
  { value: "list", label: "List" },
  { value: "month", label: "Monthly" },
];

export function parseLayout(value: string | null): ScheduleLayout {
  return value === "month" ? value : "list";
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `value` if it's a real calendar date such as "2027-03-17", otherwise null. */
export function parseDate(value: string | null): string | null {
  const match = value ? DATE.exec(value) : null;
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return toKey(date) === value ? value : null;
}

// Calendar days are handled as UTC midnights, where every day is 24 hours long.
const fromKey = (key: string) => new Date(`${key}T00:00:00Z`);
const toKey = (date: Date) => date.toISOString().slice(0, 10);

export function addDays(key: string, days: number): string {
  const date = fromKey(key);
  date.setUTCDate(date.getUTCDate() + days);
  return toKey(date);
}

/** The first day of the month `months` away from `key`'s month. */
export function addMonths(key: string, months: number): string {
  const date = fromKey(key);
  return toKey(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1)));
}

/** "2027-03-01" for any day in March 2027. */
export const monthStart = (key: string) => `${key.slice(0, 7)}-01`;

/**
 * The Monthly view's grid for the month holding `key`: whole weeks, Sunday first, from the week of
 * the 1st to the week of the last day, so it has 4 to 6 rows. Days from the months either side fill
 * the first and last weeks.
 */
export function monthGrid(key: string): { date: string; inMonth: boolean }[][] {
  const first = monthStart(key);
  const next = addMonths(key, 1);
  let day = addDays(first, -fromKey(first).getUTCDay());
  const weeks: { date: string; inMonth: boolean }[][] = [];
  while (day < next) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      week.push({ date: day, inMonth: day >= first && day < next });
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** The days the Monthly view shows for `date`'s month, first and last inclusive, for fetching its events. */
export function monthDays(date: string): { first: string; last: string } {
  const weeks = monthGrid(date);
  return { first: weeks[0]![0]!.date, last: weeks.at(-1)![6]!.date };
}

/**
 * The instants a view's days run between in `zone`: from the first day's start to the start of the
 * day after the last. A day starts at midnight, or at 1 AM where clocks skip midnight that day.
 */
export function viewRange(days: { first: string; last: string }, zone: string): { from: Date; to: Date } {
  const dayStart = (date: string) => {
    const midnight = zonedToInstant(date, "00:00", zone);
    return midnight === "nonexistent" ? (zonedToInstant(date, "01:00", zone) as Date) : midnight;
  };
  return { from: dayStart(days.first), to: dayStart(addDays(days.last, 1)) };
}

/** Minutes after midnight for a clock time such as "13:30". */
export function clockMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
}
