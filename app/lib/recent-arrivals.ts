import { instantToZoned } from "~/lib/zoned-time";

/** How long the dashboard says when a member arrived. Beyond it, only that they did. */
const DATED_DAYS = 14;

/** "Today", "Yesterday" or "5 days ago" by the calendar in `zone`, or null after two weeks. */
export function arrivedLabel(arrivedAt: Date, now: Date, zone: string): string | null {
  const dayOf = (instant: Date) => Date.parse(instantToZoned(instant, zone).date);
  const days = Math.max(0, Math.round((dayOf(now) - dayOf(arrivedAt)) / 86_400_000));
  if (days > DATED_DAYS) return null;
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}
