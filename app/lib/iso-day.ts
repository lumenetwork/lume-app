/** An instant's calendar day in UTC, as "2027-03-14". For a day in someone's own zone, use `instantToZoned`. */
export const isoDay = (instant: Date): string => instant.toISOString().slice(0, 10);
