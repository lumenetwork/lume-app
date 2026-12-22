import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFetchers, useNavigation } from "react-router";

import { BUILD_ID } from "~/lib/build-id";
import {
  documentLoadPath,
  lastRequestWasSubmission,
  navigationToResume,
  pageNavigationTarget,
  type RememberedNavigation,
  shouldCheckVersion,
  shouldReloadErrorPage,
  isStaleBuild,
} from "~/lib/stale-tab";

/*
 * Whether a deploy has replaced this tab's code (docs/strategy-deployment.md). Kept outside React
 * so it survives in-app navigation and every part of the page shares one answer.
 */
let stale = false;
let lastCheckedAt = Date.now();
const listeners = new Set<() => void>();

/** Whether the tab's latest request sent a form. Kept outside React for the error page to read. */
let afterSubmission = false;

/** Set once a page restored by Back is reloading, so an error on it in the meantime stays quiet. */
let reloadingRestoredPage = false;

/** Where a page navigation in progress is going, kept for the reload a deploy can force. */
const PENDING_KEY = "lume-pending-navigation";

/** The build an error page last reloaded itself from. */
const ERROR_RELOAD_KEY = "lume-error-reloaded-from";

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
 *   reload this sends the member on to where they were going;
 * - reloads a page that Back restores from the browser's memory halfway through leaving it.
 */
export function useStaleTabCheck() {
  const navigation = useNavigation();
  const leaving = useRef(false);
  useEffect(() => {
    leaving.current = navigation.state !== "idle";
  }, [navigation]);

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
    // A page left by a whole page load is restored still trying to leave. React Router fails that
    // navigation, showing an error under the address of the page the member just came back from.
    // This listener was added first, so it runs first and React Router's never does.
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted || !leaving.current) return;
      event.stopImmediatePropagation();
      reloadingRestoredPage = true;
      // React Router also gives up on a timer, which would show the error and change the address
      // before the reload lands. The reload replaces this page, so none of its timers matter now.
      for (let id = window.setTimeout(() => {}); id > 0; id--) window.clearTimeout(id);
      try {
        // Otherwise the reload would resume the navigation the member came back from.
        sessionStorage.removeItem(PENDING_KEY);
      } catch {
        // Storage can be off; then nothing was remembered.
      }
      window.location.reload();
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  const fetchers = useFetchers();
  useEffect(() => {
    afterSubmission = lastRequestWasSubmission(afterSubmission, navigation, fetchers);
  }, [navigation, fetchers]);

  const isStale = useTabIsStale();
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

/**
 * For error pages. Code a deploy replaced can fail against the new server, so this asks which build
 * is live, and reloads the page onto it when `shouldReloadErrorPage` allows. `reloading` is true
 * from then on; `stale` without it means the member has to choose to reload.
 */
export function useStaleErrorPage(): { stale: boolean; reloading: boolean } {
  const isStale = useTabIsStale();
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    void checkLiveBuild({ force: true });
  }, []);

  useEffect(() => {
    if (reloadingRestoredPage) return;
    try {
      const reloadedFrom = sessionStorage.getItem(ERROR_RELOAD_KEY);
      if (!shouldReloadErrorPage({ stale: isStale, afterSubmission, build: BUILD_ID, reloadedFrom })) return;
      sessionStorage.setItem(ERROR_RELOAD_KEY, BUILD_ID);
    } catch {
      // Storage can be off; then nothing would stop a second reload, so leave it to the member.
      return;
    }
    setReloading(true);
    window.location.reload();
  }, [isStale]);

  return { stale: isStale, reloading: reloading || reloadingRestoredPage };
}
