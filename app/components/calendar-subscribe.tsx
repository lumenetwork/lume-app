import { useState } from "react";
import { useFetcher } from "react-router";

import { ExternalLink } from "~/components/external-link";

function CopyRow({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false);
  const webcal = url.replace(/^https?:/, "webcal:");
  // Neither link is documented by its vendor; both open a confirm-subscription screen. Google takes a
  // webcal address; Outlook.com takes https. Encoding keeps the feed's own ?token= in the parameter.
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  const outlook = `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}`;
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium text-ink">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input readOnly value={url} className="min-w-0 flex-1 border border-border-control bg-surface-alt/50 px-2 py-1 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label={label} />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => {})}
        >
          {copied ? "✓ Copied" : "Copy"}
        </button>
        <ExternalLink href={google} className="text-xs">Add to Google Calendar</ExternalLink>
        <ExternalLink href={outlook} className="text-xs">Add to Outlook.com</ExternalLink>
        <a href={webcal} className="text-xs">Open in calendar app</a>
        <a href={url} className="text-xs" download>Download .ics</a>
      </div>
    </div>
  );
}

/**
 * Live calendar feeds (CAL-6): the whole Lume calendar and the member's own schedule, as private
 * ICS addresses their calendar app polls. The links are always shown; resetting them, for links
 * shared by mistake, makes new ones and stops the old ones working.
 */
export function CalendarSubscribe({ origin, token }: { origin: string; token: string }) {
  const reset = useFetcher<{ ok?: boolean }>();
  const all = `${origin}/calendar.ics?token=${token}`;
  const mine = `${origin}/calendar/my/${token}.ics`;

  return (
    <details className="panel p-4">
      <summary className="cursor-pointer font-semibold text-ink">Subscribe in your calendar app</summary>
      <div className="mt-3 space-y-4 text-sm text-ink">
        <p>
          Add Lume's events to Google Calendar, Apple Calendar or Outlook. They stay up to date as events are
          added, moved or cancelled, though Google and Outlook can take hours to show a change. Meeting links
          aren't included: open an event from your calendar to RSVP and get it.
        </p>
        <p>These links are yours alone. Keep them private, as anyone with them can see the calendar.</p>
        {/* Keyed by address, so "Copied" clears when a reset changes it. */}
        <CopyRow key={all} label="All Lume events" url={all} />
        <CopyRow key={mine} label="My Schedule (events I'm going to or hosting)" url={mine} />
        <reset.Form method="post" className="space-y-1 border-t border-border-subtle pt-3">
          <input type="hidden" name="intent" value="rotate_feed" />
          <p className="text-ink-muted">
            Shared a link by mistake? Reset them to make new ones. The old links stop working, so any
            calendar subscribed with them stops updating until you subscribe again.
          </p>
          <button type="submit" disabled={reset.state !== "idle"} className="btn btn-quiet btn-sm">
            Reset links
          </button>
          {reset.state === "idle" && reset.data?.ok && (
            <p role="status" className="text-ink-muted">New links made. The old ones no longer work.</p>
          )}
        </reset.Form>
      </div>
    </details>
  );
}
