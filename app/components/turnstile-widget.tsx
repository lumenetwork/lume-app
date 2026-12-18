import { useEffect, useRef } from "react";
import { useNavigation } from "react-router";

const TEST_SITE_KEY = "1x00000000000000000000AA";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileAppearance = "always" | "execute" | "interaction-only";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: { sitekey: string; appearance?: TurnstileAppearance },
  ) => string | undefined;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptLoad: Promise<TurnstileApi> | null = null;

/** Loads Turnstile's script once per page, for explicit rendering. */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptLoad ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile didn't load."));
    script.onerror = () => {
      scriptLoad = null;
      reject(new Error("Turnstile's script failed to load."));
    };
    document.head.appendChild(script);
  });
  return scriptLoad;
}

/**
 * Cloudflare Turnstile on public forms. It renders the widget from an effect, after React has
 * hydrated the page: rendered from markup, Turnstile's widget landed before hydration and React
 * replaced it, so a form on a page loaded directly had no token. The widget adds the
 * `cf-turnstile-response` field the server checks, and gets a fresh token after each submission,
 * since a token works only once. Turnstile's documented test key gets a fixed token instead, so
 * local development and e2e tests work offline.
 *
 * `appearance: "interaction-only"` keeps the widget hidden unless Turnstile needs the visitor to
 * click, for a secondary button such as Resend.
 */
export function TurnstileWidget({
  siteKey,
  appearance = "always",
}: {
  siteKey: string | null;
  appearance?: TurnstileAppearance;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const live = Boolean(siteKey) && siteKey !== TEST_SITE_KEY;

  useEffect(() => {
    if (!live || !siteKey) return;
    let cancelled = false;
    loadTurnstile()
      .then((turnstile) => {
        if (!cancelled && container.current) {
          widgetId.current = turnstile.render(container.current, { sitekey: siteKey, appearance });
        }
      })
      .catch((error: unknown) => console.error(error));
    return () => {
      cancelled = true;
      if (widgetId.current !== undefined) window.turnstile?.remove(widgetId.current);
      widgetId.current = undefined;
    };
  }, [live, siteKey, appearance]);

  // A submission spends the token; once it's back (the form showing an error, say), get a new one.
  const navigating = useNavigation().state !== "idle";
  const wasNavigating = useRef(false);
  useEffect(() => {
    if (wasNavigating.current && !navigating && widgetId.current !== undefined) {
      window.turnstile?.reset(widgetId.current);
    }
    wasNavigating.current = navigating;
  }, [navigating]);

  if (!siteKey) return null;
  return (
    <div className="pt-2">
      <div ref={container} />
      {live ? null : <input type="hidden" name="cf-turnstile-response" value="test-turnstile-token" />}
    </div>
  );
}
