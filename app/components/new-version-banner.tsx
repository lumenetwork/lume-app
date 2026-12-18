import { useEffect, useState } from "react";

import { useTabIsStale } from "~/components/use-stale-tab";
import { parseDismissedAt, shouldShowNewVersionBanner } from "~/lib/stale-tab";

const DISMISSED_KEY = "lume-new-version-dismissed";

/**
 * Tells someone whose tab is running replaced code that a new version is out. It never reloads
 * by itself, so nothing typed is lost; a dismissal keeps it away for 8 hours.
 */
export function NewVersionBanner() {
  const stale = useTabIsStale();
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [, setFocusedAt] = useState(0);

  useEffect(() => {
    try {
      setDismissedAt(parseDismissedAt(localStorage.getItem(DISMISSED_KEY)));
    } catch {
      // Storage can be off; then no dismissal was kept.
    }
    // A dismissal runs out while the tab is away, so look again when the member comes back.
    const onFocus = () => setFocusedAt(Date.now());
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  if (!shouldShowNewVersionBanner(stale, dismissedAt, Date.now())) return null;

  const dismiss = () => {
    const at = Date.now();
    try {
      localStorage.setItem(DISMISSED_KEY, String(at));
    } catch {
      // Storage can be off; the dismissal then lasts until the page reloads.
    }
    setDismissedAt(at);
  };

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-[60] flex items-center gap-3 rounded-md border border-[#e3e3e3] bg-white px-4 py-3 text-sm text-ink shadow-lg sm:right-auto sm:max-w-md"
    >
      <p className="flex-1">
        A new version of Lume is ready.{" "}
        <button type="button" onClick={() => window.location.reload()} className="cursor-pointer font-semibold underline">
          Reload
        </button>{" "}
        when you&rsquo;re ready.
      </p>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="cursor-pointer rounded-md px-2 text-xl leading-none opacity-70 hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}
