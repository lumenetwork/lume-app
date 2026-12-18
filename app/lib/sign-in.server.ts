import type { User } from "@supabase/supabase-js";
import { data, redirect } from "react-router";

import type { RequestServices } from "~/context";
import { resolvePostSignIn, startSignInOrOtp } from "~/lib/auth.server";
import { clearInviteCookie, readInviteCookie } from "~/lib/invites.server";

/**
 * The server side of the sign-in form, shared by every page that shows it (`/sign-in`, `/join`),
 * and the one place a sign-in finishes, whether by email link, 6-digit code or Google.
 */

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
