function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host === "::1" ||
    host === "::" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (/^(fc|fd)[0-9a-f:]+$/i.test(host) || /^fe80:/i.test(host)) return true;

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

/**
 * An address someone typed or imported, normalized, or null unless it's a public http(s) one. Refuses
 * script and file URLs, embedded passwords, and private, loopback and cloud-metadata hosts.
 */
export function safePublicUrl(
  raw: unknown,
  options: { httpsOnly?: boolean } = {},
): string | null {
  if (typeof raw !== "string" || !URL.canParse(raw.trim())) return null;
  const parsed = new URL(raw.trim());
  if (parsed.protocol !== "https:" && (options.httpsOnly || parsed.protocol !== "http:")) return null;
  if (parsed.username || parsed.password) return null;
  if (isBlockedHostname(parsed.hostname)) return null;
  return parsed.toString();
}
