import { useState } from "react";
import { useFetcher } from "react-router";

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
        <a href={google} className="text-xs" target="_blank" rel="noopener noreferrer">Add to Google Calendar</a>
        <a href={outlook} className="text-xs" target="_blank" rel="noopener noreferrer">Add to Outlook.com</a>
        <a href={webcal} className="text-xs">Open in calendar app</a>
        <a href={url} className="text-xs" download>Download .ics</a>
      </div>
    </div>
  );
}

/**
 * Live calendar feeds (CAL-6): the whole Lume calendar and the member's own schedule, as private
 * ICS addresses their calendar app polls. The addresses carry a secret token shown only when it's
 * made, so the panel offers to make new ones (which stops the old ones) rather than show them again.
 */
export function CalendarSubscribe({ origin, tokenInfo }: { origin: string; tokenInfo: { rotatedAt: string } | null }) {
  const fetcher = useFetcher<{ feedToken?: string }>();
  const token = fetcher.data?.feedToken ?? null;

  return (
    <details className="bg-surface-alt p-4">
      <summary className="cursor-pointer font-semibold text-ink">Subscribe in your calendar app</summary>
      <div className="mt-3 space-y-3 text-sm text-ink">
        <p>
          Add Lume's events to Google Calendar, Apple Calendar or Outlook. They stay up to date as events are
          added, moved or cancelled, though Google and Outlook can take hours to show a change. Meeting links
          aren't included: open an event from your calendar to RSVP and get it.
        </p>
        {token ? (
          <div className="space-y-3 border border-accent/30 bg-accent/5 p-3">
            <p className="font-medium">Copy these now: they won't be shown again. Keep them private, as anyone with them can see the calendar.</p>
            <CopyRow label="All Lume events" url={`${origin}/calendar.ics?token=${token}`} />
            <CopyRow label="My Schedule (events I'm going to or hosting)" url={`${origin}/calendar/my/${token}.ics`} />
          </div>
        ) : tokenInfo ? (
          <p className="text-ink-muted">Your feed links have been active since {new Date(tokenInfo.rotatedAt).toLocaleDateString()}. Lost them? Make new ones below; the old links stop working.</p>
        ) : null}
        <fetcher.Form method="post">
          <input type="hidden" name="intent" value="rotate_feed" />
          <button type="submit" disabled={fetcher.state !== "idle"} className="btn btn-sm">
            {tokenInfo || token ? "Make new feed links" : "Get my feed links"}
          </button>
        </fetcher.Form>
      </div>
    </details>
  );
}
