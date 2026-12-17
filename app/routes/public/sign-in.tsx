import { Link, redirect } from "react-router";

import { SignInForm } from "~/components/sign-in-form";
import { servicesContext } from "~/context";
import { signInFormAction, signInFormSettings } from "~/lib/sign-in.server";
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
  return signInFormSettings(request, services);
}

export async function action({ request, context }: Route.ActionArgs) {
  return signInFormAction(request, context.get(servicesContext));
}

export default function SignIn({ loaderData, actionData }: Route.ComponentProps) {
  const actionError = actionData && "error" in actionData ? actionData.error : null;
  const sentTo = actionData && "sentTo" in actionData ? actionData.sentTo : null;

  return (
    <div className="container-narrow py-12">
      <h1 className="text-heading-1 font-medium text-brand-dark">Sign in to the members&rsquo; area</h1>
      <p className="mt-3 text-ink">
        Enter your email and we'll send you a one-time sign-in link and code
        {loaderData.googleEnabled ? ", or continue with Google" : ""}. Returning Lume members are
        recognized automatically by email.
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
