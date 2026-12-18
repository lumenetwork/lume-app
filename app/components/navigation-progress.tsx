import { useEffect, useState } from "react";
import { useNavigation } from "react-router";

/** Navigations quicker than this finish before the bar would show, so it doesn't flicker. */
const SHOW_AFTER_MS = 150;

/**
 * A thin bar across the top of the window while the app loads the next page, on the public site
 * and in the members' app alike. Without it, a link that closes the mobile menu leaves the old
 * page showing until the next one arrives, which looks like a tap that did nothing. Form
 * submissions show their own busy buttons, and fetchers (votes, RSVPs) don't navigate, so the
 * bar shows only for page loads.
 */
export function NavigationProgress() {
  const loading = useNavigation().state === "loading";
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!loading) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [loading]);

  if (!visible) return null;
  return <div role="progressbar" aria-label="Loading page" className="navigation-progress" />;
}
