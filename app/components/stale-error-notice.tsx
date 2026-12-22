/** What an error page says when a deploy has replaced the tab's code (`useStaleErrorPage`). */
export function StaleErrorNotice({ stale, reloading }: { stale: boolean; reloading: boolean }) {
  if (reloading) return <p className="mt-4">Loading the new version of the Lume app…</p>;
  if (!stale) return null;
  return (
    <p className="mt-4">
      A new version of the Lume app is out, and this page is still running the old one.{" "}
      <button type="button" onClick={() => window.location.reload()} className="cursor-pointer font-semibold underline">
        Reload
      </button>{" "}
      to try again on the new version.
    </p>
  );
}
