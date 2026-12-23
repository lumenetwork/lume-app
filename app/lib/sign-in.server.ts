/**
 * The server side of signing in: the form that `/sign-in` and `/join` show, and the one place every
 * sign-in finishes, whether by email link, 6-digit code or Google. Each attempt is recorded in
 * `auth_events`.
 */
import type { AuthError, User } from "@supabase/supabase-js";
import { data, redirect } from "react-router";

import type { RequestServices } from "~/context";
import { authErrorDetail, type AuthEvent, type RecordAuthEvent } from "~/lib/auth-events.server";
import { EMAIL_LINK_TYPE } from "~/lib/email-link";
import { readText } from "~/lib/form-fields";
import { clearInviteCookie, pendingInviteCode } from "~/lib/invites.server";
import { resolvePostSignIn, type VerifiedUser } from "~/lib/post-sign-in.server";
import { normalizeEmail } from "~/lib/validation";

/** An answer that keeps the form up. `sentTo` is the address whose code step should stay up too. */
const refuse = (status: number, error: string, sentTo: string | null = null) => data({ error, sentTo }, { status });

const NOT_CONFIGURED = "Sign-in is not configured yet on this environment.";

const callbackUrl = (request: Request) => new URL("/auth/callback", request.url);

/** Sends someone to Google, which returns them to `/auth/callback`. Where they go after that depends on who they are. */
async function startGoogleSignIn(request: Request, { supabase }: RequestServices) {
  if (!supabase) return refuse(503, NOT_CONFIGURED);
  const { data: started, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callbackUrl(request).toString() },
  });
  if (error || !started.url) return refuse(503, "Google sign-in isn't available right now.");
  throw redirect(started.url);
}

/**
 * Emails someone a sign-in link and a 6-digit code. Callers check Turnstile first. The answer's
 * `sendId`, new with each email, restarts the code step's Resend wait (`EmailCodeStep`).
 */
export async function sendSignInEmail(request: Request, services: RequestServices, email: string) {
  if (!services.supabase) return refuse(503, NOT_CONFIGURED);
  // The email template appends `&token_hash=…` to this URL, so it always carries a query string
  // (supabase/templates/sign-in.html). A pending invite rides in the link too, so it's redeemed
  // in whichever browser opens it, not only the one holding the invite cookie.
  const landing = callbackUrl(request);
  landing.searchParams.set("type", EMAIL_LINK_TYPE);
  const inviteCode = pendingInviteCode(request);
  if (inviteCode) landing.searchParams.set("invite", inviteCode);

  const { error } = await services.supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: landing.toString() },
  });
  await services.recordAuthEvent({
    kind: "link_requested",
    outcome: error ? "failed" : "succeeded",
    email,
    detail: authErrorDetail(error),
  });
  if (error) return refuse(502, "We couldn't send the sign-in email. Wait a moment and try again.");
  return data({ error: null, sentTo: email, sendId: crypto.randomUUID() });
}

/** Checks the 6-digit code from a sign-in email and, if it's right, signs the member in. */
export async function checkSignInCode(
  request: Request,
  services: RequestServices,
  form: FormData,
  inviteCode: string | null,
) {
  if (!services.supabase) return refuse(503, NOT_CONFIGURED);
  const email = normalizeEmail(form.get("email"));
  if (!email) return refuse(400, "Enter a valid email address.");

  const token = readText(form, "token");
  if (!/^\d{6}$/.test(token)) {
    await services.recordAuthEvent({ kind: "sign_in", method: "email_code", outcome: "failed", email, detail: "malformed_code" });
    return refuse(400, "Enter the 6-digit code from your email.", email);
  }
  const answer = await services.supabase.auth.verifyOtp({ email, token, type: "email" });
  const user = await recordSignIn(services.recordAuthEvent, answer, { tried: "email_code", email });
  if (!user) {
    return refuse(400, "That code didn't match or has expired. Check it, or resend the email below.", email);
  }
  return completeSignIn(request, services, user, inviteCode);
}

/**
 * The user in Supabase Auth's answer to a sign-in attempt, or null if it was refused. Either way the
 * attempt is recorded in `auth_events`: a refused one under `tried`, the method it came by.
 */
export async function recordSignIn(
  record: RecordAuthEvent,
  { data: { user }, error }: { data: { user: User | null }; error: AuthError | null },
  { tried, email, methodOf = () => tried }: {
    tried: NonNullable<AuthEvent["method"]>;
    email?: string;
    /** The method a successful sign-in turned out to be, when that's known only then. */
    methodOf?: (user: User) => NonNullable<AuthEvent["method"]>;
  },
): Promise<User | null> {
  if (error || !user) {
    await record({ kind: "sign_in", method: tried, outcome: "failed", email, detail: authErrorDetail(error) ?? "no_user" });
    return null;
  }
  await record({ kind: "sign_in", method: methodOf(user), outcome: "succeeded", email: email ?? user.email, userId: user.id });
  return user;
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

/** Handles the sign-in form. Sending an email needs a passed Turnstile check. */
export async function signInFormAction(request: Request, services: RequestServices) {
  const form = await request.formData();
  switch (form.get("intent") ?? "email") {
    case "google":
      return startGoogleSignIn(request, services);
    case "verify_otp":
      return checkSignInCode(request, services, form, pendingInviteCode(request));
    case "email": {
      const turnstile = await services.verifyTurnstile(form.get("cf-turnstile-response"), "auth");
      if (!turnstile.ok) return refuse(turnstile.status, turnstile.error);
      const email = normalizeEmail(form.get("email"));
      return email ? sendSignInEmail(request, services, email) : refuse(400, "Enter a valid email address.");
    }
    default:
      return refuse(400, "Unknown action.");
  }
}

/**
 * Finishes a verified sign-in: settles what it makes of the member (`resolvePostSignIn`), emails the
 * Admins about a new application, clears an invite's cookie once it's been tried, and redirects to
 * wherever the member goes next.
 */
export async function completeSignIn(
  request: Request,
  services: RequestServices,
  user: VerifiedUser,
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
  if (inviteCode) headers.set("Set-Cookie", clearInviteCookie(request.url));
  throw redirect(nextPath, { status, headers });
}
