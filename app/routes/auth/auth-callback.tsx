import { useEffect, useRef } from "react";
import { redirect } from "react-router";

import { servicesContext } from "~/context";
import { authErrorDetail } from "~/lib/auth-events.server";
import { readEmailLink } from "~/lib/email-link";
import { normalizeInviteCode } from "~/lib/invites";
import { readInviteCookie } from "~/lib/invites.server";
import { completeSignIn } from "~/lib/sign-in.server";
import type { Route } from "./+types/auth-callback";

/**
 * Where sign-in lands: Google's OAuth redirect and every sign-in email link.
 *
 * An email link is a GET that only renders a page which posts the link's token back here; the
 * POST verifies it. Email security scanners, such as Microsoft Defender Safe Links, fetch links
 * to check them but don't submit forms, so they can't use up the single-use token before the
 * member's own click. The token is verified on the server with `verifyOtp`, which works in any
 * browser, not only the one that asked for the email.
 *
 * Google's redirect, and links in emails from before the token-hash template, carry a PKCE
 * `code` instead, which only the browser that started sign-in can exchange.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    const services = context.get(servicesContext);
    if (!services.supabase) throw redirect("/sign-in?error=link");
    const { data, error } = await services.supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) {
      await services.recordAuthEvent({
        kind: "sign_in",
        method: "pkce",
        outcome: "failed",
        detail: authErrorDetail(error) ?? "no_user",
      });
      throw redirect("/sign-in?error=link");
    }
    await services.recordAuthEvent({
      kind: "sign_in",
      // Google, or an email link from before the token-hash template.
      method: data.user.app_metadata?.provider === "google" ? "google" : "email_link",
      outcome: "succeeded",
      email: data.user.email,
      userId: data.user.id,
    });
    return completeSignIn(request, services, data.user, readInviteCookie(request));
  }

  const link = readEmailLink(url.searchParams);
  if (!link) throw redirect("/sign-in?error=link");
  return { ...link, invite: normalizeInviteCode(url.searchParams.get("invite")) };
}

export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const link = readEmailLink(form);
  if (!link) throw redirect("/sign-in?error=link", 303);

  const services = context.get(servicesContext);
  if (!services.supabase) throw redirect("/sign-in?error=link", 303);
  const { data, error } = await services.supabase.auth.verifyOtp({
    token_hash: link.tokenHash,
    type: link.type,
  });
  if (error || !data.user) {
    await services.recordAuthEvent({
      kind: "sign_in",
      method: "email_link",
      outcome: "failed",
      detail: authErrorDetail(error) ?? "no_user",
    });
    throw redirect("/sign-in?error=link", 303);
  }
  await services.recordAuthEvent({
    kind: "sign_in",
    method: "email_link",
    outcome: "succeeded",
    email: data.user.email,
    userId: data.user.id,
  });

  const invite = normalizeInviteCode(form.get("invite")) ?? readInviteCookie(request);
  return completeSignIn(request, services, data.user, invite, 303);
}

// The page holds the one-time token.
export function headers() {
  return { "Cache-Control": "no-store" };
}

export function meta() {
  return [{ title: "Signing you in… | Lume Network" }, { name: "robots", content: "noindex" }];
}

export default function AuthCallback({ loaderData }: Route.ComponentProps) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.submit();
  }, []);

  return (
    <main className="container-narrow py-24 text-center">
      <p className="text-heading-3 font-medium text-brand-dark">Signing you in…</p>
      {/* A plain form, not React Router's, so the POST is a full page load that sets the session cookies. */}
      <form ref={form} method="post" action="/auth/callback" className="mt-6">
        <input type="hidden" name="token_hash" value={loaderData.tokenHash} />
        <input type="hidden" name="type" value={loaderData.type} />
        {loaderData.invite ? <input type="hidden" name="invite" value={loaderData.invite} /> : null}
        <noscript>
          <button type="submit" className="btn">
            Continue
          </button>
        </noscript>
      </form>
    </main>
  );
}
