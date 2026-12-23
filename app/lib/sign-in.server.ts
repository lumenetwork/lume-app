import type { User } from "@supabase/supabase-js";
import { data, redirect } from "react-router";

import type { RequestServices } from "~/context";
import { authErrorDetail, type RecordAuthEvent } from "~/lib/auth-events.server";
import { EMAIL_LINK_TYPE } from "~/lib/email-link";
import { readText } from "~/lib/form-fields";
import { clearInviteCookie, readInviteCookie } from "~/lib/invites.server";
import { resolvePostSignIn } from "~/lib/post-sign-in.server";
import type { SupabaseClient } from "~/lib/supabase.server";
import { normalizeEmail } from "~/lib/validation";

/**
 * The server side of the sign-in form, shared by every page that shows it (`/sign-in`, `/join`),
 * and the one place a sign-in finishes, whether by email link, 6-digit code or Google.
 */

/**
 * Starts Magic Link, 6-digit OTP verification, or Google OAuth sign-in. Where the member goes
 * afterwards isn't passed along: `resolvePostSignIn` works it out from who they are. Records each
 * sign-in email sent or refused and each 6-digit code tried in `auth_events`; Google's outcome is
 * recorded where it lands, at `/auth/callback`.
 */
export async function startSignInOrOtp(
  request: Request,
  form: FormData,
  supabase: SupabaseClient | null,
  record: RecordAuthEvent,
) {
  if (!supabase) {
    return data(
      { error: "Sign-in is not configured yet on this environment.", sentTo: null },
      { status: 503 },
    );
  }

  const callbackUrl = new URL("/auth/callback", request.url);

  const intent = String(form.get("intent") ?? "email");

  if (intent === "google") {
    const result = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl.toString() },
    });
    if (result.error || !result.data.url) {
      return data(
        { error: "Google sign-in isn't available right now.", sentTo: null },
        { status: 503 },
      );
    }
    throw redirect(result.data.url);
  }

  const email = normalizeEmail(form.get("email"));
  if (!email) {
    return data({ error: "Enter a valid email address.", sentTo: null }, { status: 400 });
  }

  if (intent === "verify_otp") {
    const token = readText(form, "token");
    if (!/^\d{6}$/.test(token)) {
      await record({ kind: "sign_in", method: "email_code", outcome: "failed", email, detail: "malformed_code" });
      return data(
        { error: "Enter the 6-digit code from your email.", sentTo: email },
        { status: 400 },
      );
    }
    const { data: verified, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: "email",
    });
    if (error || !verified.user) {
      await record({
        kind: "sign_in",
        method: "email_code",
        outcome: "failed",
        email,
        detail: authErrorDetail(error) ?? "no_user",
      });
      return data(
        { error: "That code didn't match or has expired. Check it, or resend the email below.", sentTo: email },
        { status: 400 },
      );
    }
    await record({ kind: "sign_in", method: "email_code", outcome: "succeeded", email, userId: verified.user.id });
    return { verifiedUser: verified.user };
  }

  // Only "email" sends one: callers check Turnstile for that intent, so any other name would skip it.
  if (intent !== "email") return data({ error: "Unknown action.", sentTo: null }, { status: 400 });

  // The email template appends `&token_hash=…` to this URL, so it always carries a query string
  // (supabase/templates/sign-in.html). A pending invite rides in the link too, so it's redeemed
  // in whichever browser opens it, not only the one holding the invite cookie.
  const emailRedirect = new URL(callbackUrl);
  emailRedirect.searchParams.set("type", EMAIL_LINK_TYPE);
  const inviteCode = readInviteCookie(request);
  if (inviteCode) emailRedirect.searchParams.set("invite", inviteCode);
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: emailRedirect.toString() },
  });
  await record({
    kind: "link_requested",
    outcome: error ? "failed" : "succeeded",
    email,
    detail: authErrorDetail(error),
  });
  if (error) {
    return data(
      { error: "We couldn't send the sign-in email. Wait a moment and try again.", sentTo: null },
      { status: 502 },
    );
  }
  // A new `sendId` with each email restarts the code step's Resend wait (`EmailCodeStep`).
  return data({ error: null, sentTo: email, sendId: crypto.randomUUID() });
}

/** What a page needs to show the sign-in form, including the message for an expired link. */
export function signInFormSettings(request: Request, services: RequestServices) {
  const linkError =
    new URL(request.url).searchParams.get("error") === "link"
      ? "That sign-in link has expired or was already used. Request a fresh one below."
      : null;
  return {
    googleEnabled: services.settings.googleSignInEnabled,
    turnstileSiteKey: services.settings.turnstileSiteKey,
    linkError,
  };
}

/**
 * Handles the sign-in form: checks Turnstile before sending an email, then sends the sign-in
 * email, starts Google sign-in, or verifies a 6-digit code and finishes signing in.
 */
export async function signInFormAction(request: Request, services: RequestServices) {
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "email");

  if (intent === "email") {
    const turnstile = await services.verifyTurnstile(form.get("cf-turnstile-response"), "auth");
    if (!turnstile.ok) {
      return data({ error: turnstile.error, sentTo: null }, { status: turnstile.status });
    }
  }

  const outcome = await startSignInOrOtp(request, form, services.supabase, services.recordAuthEvent);
  if ("verifiedUser" in outcome) {
    return completeSignIn(request, services, outcome.verifiedUser, readInviteCookie(request));
  }
  return outcome;
}

/**
 * Finishes a verified sign-in: resolves claiming, the invite, a pending application and
 * onboarding, emails the Admins about a new application, clears a used invite cookie, and
 * redirects to wherever the member goes next.
 */
export async function completeSignIn(
  request: Request,
  services: RequestServices,
  user: User,
  inviteCode: string | null,
  status?: number,
): Promise<never> {
  const nextPath = await resolvePostSignIn(services.db(), user, {
    inviteCode,
    record: services.recordAuthEvent,
    notifyAdminOnApplication: async (name, applicantEmail) => {
      await services.sendEmail({
        to: services.settings.contactEmail,
        subject: `New Lume membership application: ${name}`,
        textBody: `${name} (${applicantEmail}) submitted a membership application and is waiting for admin review.`,
        stream: "outbound",
        tag: "application-received",
      });
    },
  });

  const headers = new Headers();
  if (readInviteCookie(request)) headers.set("Set-Cookie", clearInviteCookie(request.url));
  throw redirect(nextPath, { status, headers });
}
