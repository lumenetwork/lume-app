/** A post on the Updates page: a dated video with text below it. */
export type NetworkUpdate = {
  /** The day it was posted, as YYYY-MM-DD. */
  date: string;
  title: string;
  youtubeId: string;
  paragraphs: string[];
};

/** The network's updates, most recent first. */
export const networkUpdates: NetworkUpdate[] = [
  {
    date: "2026-12-19",
    title: "Lume Transformation Dec 2026",
    youtubeId: "WXoki0_N3Ro",
    paragraphs: [
      "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
      "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
    ],
  },
];

/** "December 19, 2026". */
export function formatUpdateDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}
