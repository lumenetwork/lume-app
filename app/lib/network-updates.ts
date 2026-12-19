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
      "Hello Luminaries!",
      "Welcome to the new homegrown technology platform for lumenetwork.org. Naryan and James have (vibe)coded this web app and now we have complete creative freedom (through our helpful AI coding assistants) to make our tech serve us: our needs, our values, our purposes.",
      "Everything should be considered under construction through January 20th, when we’ll meet to reactivate our calls, circles, comms, and collaborations for the next evolution of Lume. Our treasure trove of old calls, recordings, and forum posts should be online by then.",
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
