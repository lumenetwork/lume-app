import { data, Link, redirect } from "react-router";

import { SignInForm } from "~/components/sign-in-form";
import { servicesContext } from "~/context";
import { resolvePostSignIn, startSignInOrOtp } from "~/lib/auth.server";
import { readInviteCookie } from "~/lib/invites.server";
import type { Route } from "./+types/sign-in";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Sign In" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  if (services.viewer) {
    const access = await services.access();
    throw redirect(access.nextWelcomePath);
  }
  const url = new URL(request.url);
  const linkError =
    url.searchParams.get("error") === "link"
      ? "That sign-in link has expired or was already used. Request a fresh one below."
      : null;

  return {
    googleEnabled: services.settings.googleSignInEnabled,
    turnstileSiteKey: services.settings.turnstileSiteKey,
    linkError,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "email");

  if (intent === "email") {
    const turnstile = await services.verifyTurnstile(form.get("cf-turnstile-response"), "auth");
    if (!turnstile.ok) {
      return data({ error: turnstile.error, sentTo: null }, { status: turnstile.status });
    }
  }

  const outcome = await startSignInOrOtp(request, form, services.supabase);
  if ("verifiedUser" in outcome) {
    const nextPath = await resolvePostSignIn(services.db(), outcome.verifiedUser, {
      inviteCode: readInviteCookie(request),
    });
    throw redirect(nextPath);
  }
  return outcome;
}

export default function SignIn({ loaderData, actionData }: Route.ComponentProps) {
  const actionError = actionData && "error" in actionData ? actionData.error : null;
  const sentTo = actionData && "sentTo" in actionData ? actionData.sentTo : null;

  return (
    <div className="container-narrow py-12">
      <h1 className="text-heading-1 font-medium text-brand-dark">Sign in to Lume Network</h1>
      <p className="mt-3 text-ink">
        Enter your email for a one-time sign-in link, or continue with Google. Returning Lume
        members are recognized automatically by email.
      </p>

      <div className="mt-8 rounded-md border border-[#e3e3e3] bg-white p-6">
        <SignInForm
          googleEnabled={loaderData.googleEnabled}
          turnstileSiteKey={loaderData.turnstileSiteKey}
          error={actionError ?? loaderData.linkError}
          sentTo={sentTo}
        />
      </div>

      <p className="mt-6 text-sm text-muted">
        Returning from an earlier Lume membership? <Link to="/claim">Claim your account</Link>.
        New to Lume? <Link to="/apply-to-join">Learn about joining</Link>.
      </p>
    </div>
  );
}
