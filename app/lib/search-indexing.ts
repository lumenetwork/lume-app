/** The addresses search engines may list: the public website's own domain. */
const indexedHostnames = new Set(["lumenetwork.org", "www.lumenetwork.org"]);

/**
 * The X-Robots-Tag header value for a response to this URL, or null to let search engines list
 * it. Every other address, such as the app's workers.dev addresses and local development, gets
 * noindex, so a copy of the site is never listed beside the real one.
 */
export function robotsTagFor(url: URL): string | null {
  return indexedHostnames.has(url.hostname) ? null : "noindex, nofollow";
}
