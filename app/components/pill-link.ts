/** The look of one of a row of links that switch views, filled in when it's the view that's showing. */
export const pillLink = (current: boolean) =>
  `rounded-full border px-3 py-1.5 text-sm font-medium no-underline hover:no-underline ${
    current
      ? "border-accent bg-accent text-on-accent hover:text-on-accent"
      : "border-border-control text-ink hover:border-ink hover:text-ink"
  }`;
