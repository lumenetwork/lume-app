/** What becoming a member grants, however someone becomes one. */
export function oneYearFrom(date = new Date()): Date {
  const next = new Date(date);
  next.setUTCFullYear(next.getUTCFullYear() + 1);
  return next;
}
