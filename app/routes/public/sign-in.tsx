import { Link, redirect } from "react-router";

import { SignInForm } from "~/components/sign-in-form";
import { servicesContext } from "~/context";
import { signInFormAction, signInFormSettings } from "~/lib/sign-in.server";
import { normalizeEmail } from "~/lib/validation";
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
  // /claim links carry the archived member's email, so their form opens filled in.
  const prefillEmail = normalizeEmail(new URL(request.url).searchParams.get("email")) ?? "";
  return { ...signInFormSettings(request, services), prefillEmail };
}

export async function action({ request, context }: Route.ActionArgs) {
  return signInFormAction(request, context.get(servicesContext));
}

export default function SignIn({ loaderData, actionData }: Route.ComponentProps) {
  const actionError = actionData && "error" in actionData ? actionData.error : null;
  const sentTo = actionData && "sentTo" in actionData ? actionData.sentTo : null;
  const sendId = actionData && "sendId" in actionData ? actionData.sendId : null;

  return (
    <div className="container-narrow py-12">
      <h1 className="text-heading-1 font-medium text-brand-dark">Lume member sign in</h1>
      <p className="mt-3 text-ink">
        Enter your email and we&rsquo;ll send you a sign-in link and a 6-digit code
        {loaderData.googleEnabled ? ", or continue with Google" : ""}. No password needed.
      </p>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-ink">
        <li>
          <strong>Members:</strong> sign in with your usual email.
        </li>
        <li>
          <strong>Members from before the relaunch:</strong> use the email you had then.
          We&rsquo;ll recognize you and bring back your profile, connections and posts, with a
          complimentary first year.
        </li>
        <li>
          <strong>New to Lume?</strong> <Link to="/sign-up">Apply to join</Link>, or{" "}
          <Link to="/apply-to-join">read about membership</Link> first.
        </li>
      </ul>

      <div className="mt-8 rounded-md border border-[#e3e3e3] bg-white p-6">
        <SignInForm
          googleEnabled={loaderData.googleEnabled}
          turnstileSiteKey={loaderData.turnstileSiteKey}
          error={actionError ?? loaderData.linkError}
          sentTo={sentTo}
          sendId={sendId}
          defaultEmail={loaderData.prefillEmail}
        />
      </div>
    </div>
  );
}
