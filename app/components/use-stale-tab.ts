import { useEffect, useSyncExternalStore } from "react";
import { useNavigation } from "react-router";

import { BUILD_ID } from "~/lib/build-id";
import {
  documentLoadPath,
  navigationToResume,
  pageNavigationTarget,
  type RememberedNavigation,
  shouldCheckVersion,
  isStaleBuild,
} from "~/lib/stale-tab";

/*
 * Whether a deploy has replaced this tab's code (docs/strategy-deployment.md). Kept outside React
 * so it survives in-app navigation and every part of the page shares one answer.
 */
let stale = false;
let lastCheckedAt = Date.now();
const listeners = new Set<() => void>();

/** Where a page navigation in progress is going, kept for the reload a deploy can force. */
const PENDING_KEY = "lume-pending-navigation";

/** Records the build a server response reported. */
export function noteLiveBuild(build: unknown) {
  lastCheckedAt = Date.now();
  if (stale || !isStaleBuild(BUILD_ID, build)) return;
  stale = true;
  for (const listener of listeners) listener();
}

/** Asks `/version` which build is live; `force` skips the gap between checks. */
export async function checkLiveBuild({ force = false } = {}) {
  if (!force && !shouldCheckVersion({ now: Date.now(), lastCheckedAt, stale })) return;
  lastCheckedAt = Date.now();
  try {
    // The tab's own build is only there so Workers Logs show how old open tabs get.
    const response = await fetch(`/version?build=${encodeURIComponent(BUILD_ID)}`, { cache: "no-store" });
    if (response.ok) noteLiveBuild(((await response.json()) as { build?: unknown }).build);
  } catch {
    // Offline or mid-deploy: the next check tries again.
  }
}

export function useTabIsStale(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => stale,
    () => false,
  );
}

function currentPath() {
  return window.location.pathname + window.location.search + window.location.hash;
}

/**
 * Keeps the tab's answer current and acts on it:
 * - checks `/version` when the member comes back to the tab, at most every 10 minutes and never
 *   while it's hidden;
 * - once the tab is stale, loads the next page whole so it arrives on the new build;
 * - remembers where each page navigation is going while it loads. If the page's code is gone
 *   because a deploy replaced it, React Router reloads the page the tab is still on, and on that
 *   reload this sends the member on to where they were going.
 */
export function useStaleTabCheck() {
  useEffect(() => {
    try {
      const resume = navigationToResume(sessionStorage.getItem(PENDING_KEY), currentPath(), Date.now());
      sessionStorage.removeItem(PENDING_KEY);
      if (resume) {
        window.location.replace(resume);
        return;
      }
    } catch {
      // Storage can be off; then nothing was remembered.
    }

    const check = () => {
      if (document.visibilityState === "visible") void checkLiveBuild();
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  const isStale = useTabIsStale();
  const navigation = useNavigation();
  useEffect(() => {
    const path = documentLoadPath(isStale, navigation);
    if (path) {
      window.location.assign(path);
      return;
    }
    try {
      const to = pageNavigationTarget(navigation);
      if (to) {
        const remembered: RememberedNavigation = { from: currentPath(), to, at: Date.now() };
        sessionStorage.setItem(PENDING_KEY, JSON.stringify(remembered));
      } else if (navigation.state === "idle") {
        sessionStorage.removeItem(PENDING_KEY);
      }
    } catch {
      // Storage can be off; a cut-off navigation then just isn't resumed.
    }
  }, [isStale, navigation]);
}
