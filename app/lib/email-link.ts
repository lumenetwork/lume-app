/**
 * Sign-in email links. The email's link carries Supabase's one-time token hash to
 * `/auth/callback`, which verifies it on the server with `verifyOtp`, so the link works in any
 * browser, not just the one that asked for it.
 */

/** The `type` every sign-in email link carries: Supabase's `verifyOtp` type for email sign-in. */
export const EMAIL_LINK_TYPE = "email";

export type EmailLink = { tokenHash: string; type: typeof EMAIL_LINK_TYPE };

/** Reads a sign-in link's token from the query string or the callback form, or null if it isn't one. */
export function readEmailLink(params: URLSearchParams | FormData): EmailLink | null {
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  if (typeof tokenHash !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(tokenHash)) return null;
  if (type !== EMAIL_LINK_TYPE) return null;
  return { tokenHash, type };
}
