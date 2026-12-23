/** The website's one address: requests to `www` are sent here. */
const SITE_HOSTNAME = "lumenetwork.org";

type Redirect = { location: string; status: 301 | 302 };

/**
 * The old WordPress site's pages that have a lasting equivalent here. Browsers cache a 301, so only
 * mappings that won't change are permanent.
 */
const movedPages = new Map<string, string>([
  ["/homepage", "/"],
  ["/login", "/sign-in"],
  ["/account-reset", "/sign-in"],
  ["/logout", "/"],
  ["/myprofile", "/settings/profile"],
  ["/members", "/directory"],
  ["/members/members-map", "/network"],
  ["/eventscalendar", "/calendar"],
  ["/events-calendar", "/calendar"],
  ["/need-help", "/contact"],
]);

/**
 * Old pages and sections whose content isn't in the app yet, sent temporarily to the closest page:
 * the dashboard for members-only content, the home page for public pages. They're 302s so that the
 * forum and calls can take over these addresses once they're imported.
 */
const pendingPages = new Map<string, string>([
  ["/renewal", "/dashboard"],
  ["/newsletter", "/dashboard"],
  ["/members/lume-our-purpose-vision-and-practice", "/dashboard"],
  ["/2022-facilitators-training", "/dashboard"],
  ["/gathering-seattle-2025", "/"],
]);
const pendingSections = new Map<string, string>([
  ["/calls", "/dashboard"],
  ["/call", "/dashboard"],
  ["/forums", "/dashboard"],
  ["/forum", "/dashboard"],
  ["/topic", "/dashboard"],
  ["/reply", "/dashboard"],
  ["/gatherings", "/dashboard"],
  ["/gather", "/dashboard"],
  ["/gather_session", "/dashboard"],
  ["/conference", "/dashboard"],
]);

function sectionOf(path: string): string {
  const second = path.indexOf("/", 1);
  return second === -1 ? path : path.slice(0, second);
}

/**
 * Where to send a request instead of serving it, or null to serve it: `www` goes to the bare
 * domain, and the old WordPress site's addresses go to their replacements. Old addresses are
 * matched without a trailing slash, the form the old site used, and lose their query string.
 */
export function redirectFor(url: URL): Redirect | null {
  const origin = url.hostname === `www.${SITE_HOSTNAME}` ? `https://${SITE_HOSTNAME}` : url.origin;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;

  const moved = movedPages.get(path);
  if (moved) return { location: new URL(moved, origin).href, status: 301 };

  const pending = pendingPages.get(path) ?? pendingSections.get(sectionOf(path));
  if (pending) return { location: new URL(pending, origin).href, status: 302 };

  if (origin !== url.origin) {
    // Joined as text: resolved as a link, a path such as `//example.com` would be another site.
    return { location: origin + url.pathname + url.search, status: 301 };
  }
  return null;
}
