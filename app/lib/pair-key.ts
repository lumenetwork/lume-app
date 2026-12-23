/** The same key for two things whichever way round they're given, such as the two ends of a connection. */
export const pairKey = (a: string, b: string): string => (a < b ? `${a}:${b}` : `${b}:${a}`);
