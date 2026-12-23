import { useId, useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";

import { AccountBox, AccountPage } from "~/components/account-page";
import { EmailCodeStep } from "~/components/email-code-step";
import { type ControlProps, CountryOptions } from "~/components/form-fields";
import { SiteFieldError, SiteFormError } from "~/components/messages";
import { TurnstileWidget } from "~/components/turnstile-widget";
import { servicesContext, type RequestServices } from "~/context";
import { emailHasUnclaimedArchive } from "~/lib/archive-claim.server";
import { parseColdApplicationForm } from "~/lib/onboarding";
import { pick } from "~/lib/pick";
import { checkSignInCode, completeSignIn, sendSignInEmail } from "~/lib/sign-in.server";
import { saveSignUpDraft } from "~/lib/sign-up-drafts.server";
import { normalizeEmail } from "~/lib/validation";
import type { Route } from "./+types/sign-up";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Apply to Join" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const url = new URL(request.url);
  const prefillEmail = url.searchParams.get("email") ?? "";

  if (services.viewer) {
    const access = await services.access();
    if (access.hasUnclaimedArchive) throw redirect("/claim");
    if (access.status === "active") throw redirect(access.nextWelcomePath);
    if (access.status === "deactivated") throw redirect("/deactivated");
  }

  return {
    turnstileSiteKey: services.settings.turnstileSiteKey,
    prefillEmail: services.viewer?.email ?? prefillEmail,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const form = await request.formData();
  const intent = String(form.get("intent") ?? "apply");

  // The code confirms an application, so it leaves an invite the visitor also holds alone. The link in
  // the same email carries the invite and accepts it instead.
  if (intent === "verify_otp") return checkSignInCode(request, services, form, null);

  const turnstile = await services.verifyTurnstile(form.get("cf-turnstile-response"), "auth");

  // The code step's Resend: the form is already saved, so this only sends the email again.
  if (intent === "resend") {
    const email = normalizeEmail(form.get("email"));
    if (!email) return data({ error: "Enter a valid email address.", sentTo: null }, { status: 400 });
    if (!turnstile.ok) return data({ error: turnstile.error, sentTo: email }, { status: turnstile.status });
    const recognized = await emailHasUnclaimedArchive(services.db(), email);
    return sendCode(request, services, email, recognized);
  }
  if (intent !== "apply") throw new Response("Unknown intent", { status: 400 });

  if (!turnstile.ok) {
    return data({ formError: turnstile.error }, { status: turnstile.status });
  }

  const parsed = parseColdApplicationForm(form);
  if (!parsed.ok) {
    return data({ errors: parsed.errors, fields: parsed.fields }, { status: 400 });
  }

  const { email } = parsed.value;

  // Saved for a returning member too: their welcome steps open with what they wrote here.
  await saveSignUpDraft(services.db(), parsed.value);

  const recognized = await emailHasUnclaimedArchive(services.db(), email);
  if (!recognized && services.viewer && services.viewer.email?.toLowerCase() === email) {
    return completeSignIn(request, services, { id: services.viewer.userId, email }, null);
  }

  return sendCode(request, services, email, recognized);
}

/**
 * Sends the sign-in email that confirms an application or, for an email in the archive
 * (`recognized`), signs the returning member in.
 */
async function sendCode(request: Request, services: RequestServices, email: string, recognized: boolean) {
  const sent = await sendSignInEmail(request, services, email);
  if (!("sendId" in sent.data)) return sent;
  return data({ sentTo: email, sendId: sent.data.sendId, recognizedArchiveEmail: recognized ? email : null });
}

/** A field under its label, with what's wrong shown below. `children` draws the control with the props that tie it to both. */
function Field({
  label,
  required = true,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: (control: ControlProps & { required: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[15px] font-bold text-muted">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {children({ id, required, "aria-invalid": error ? true : undefined, "aria-describedby": error && errorId })}
      <SiteFieldError id={errorId}>{error}</SiteFieldError>
    </div>
  );
}

export default function SignUp({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";

  const sentTo = pick(actionData, "sentTo");
  const recognizedArchiveEmail = pick(actionData, "recognizedArchiveEmail");
  const formError = pick(actionData, "formError");
  const otpError = pick(actionData, "error");
  const errors = pick(actionData, "errors");
  const fields = pick(actionData, "fields");

  // The code step stays up, with its heading, through a wrong code or a failed resend, which
  // return no `sendId`; each email sent shows it again.
  const sendId = pick(actionData, "sendId");
  const [codeStep, setCodeStep] = useState(
    sentTo ? { sendId, sentTo, recognized: Boolean(recognizedArchiveEmail) } : null,
  );
  if (sendId && sentTo && sendId !== codeStep?.sendId) {
    setCodeStep({ sendId, sentTo, recognized: Boolean(recognizedArchiveEmail) });
  }

  if (codeStep) {
    return (
      <AccountPage title={codeStep.recognized ? "We recognize your email" : "Confirm your email to finish applying"}>

        <SiteFormError className="mt-4">{otpError}</SiteFormError>

        <AccountBox className="mt-6">
          <EmailCodeStep
            sentTo={codeStep.sentTo}
            sendId={codeStep.sendId}
            resendIntent="resend"
            turnstileSiteKey={loaderData.turnstileSiteKey}
            verifyLabel="Verify & continue"
          >
            <p className="text-ink">
              {codeStep.recognized
                ? `Good news—${codeStep.sentTo} is in our records from before the relaunch, so there's no need to apply. Click the link we sent to your inbox (or enter the 6-digit code below) and we'll bring back your account.`
                : `We sent a verification link and 6-digit code to ${codeStep.sentTo}. Once you confirm your email, your application enters the admin review queue.`}
            </p>
          </EmailCodeStep>
        </AccountBox>
      </AccountPage>
    );
  }

  return (
    <div className="container-narrow pt-2.5 pb-12">
      <h1 className="mt-4 mb-3 text-heading-1 font-medium text-brand-dark">Join Lume Network</h1>
      <p className="mb-8 text-ink">
        Were you a member before the relaunch? <Link to="/sign-in">Sign in</Link> with the email
        you used then and we&rsquo;ll bring back your account&mdash;no application needed.
      </p>

      <SiteFormError className="mb-6">{formError ?? otpError}</SiteFormError>

      <Form method="post" className="space-y-6">
        <div className="grid gap-6 md:grid-cols-2">
          <Field label="First Name" error={errors?.firstName}>
            {(control) => (
              <input
                {...control}
                name="firstName"
                autoComplete="given-name"
                defaultValue={fields?.firstName}
                className="field"
              />
            )}
          </Field>
          <Field label="Last Name" error={errors?.lastName}>
            {(control) => (
              <input
                {...control}
                name="lastName"
                autoComplete="family-name"
                defaultValue={fields?.lastName}
                className="field"
              />
            )}
          </Field>
        </div>

        <Field label="Email" error={errors?.email}>
          {(control) => (
            <input
              {...control}
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={fields?.email ?? loaderData.prefillEmail}
              className="field"
            />
          )}
        </Field>

        <div className="grid gap-6 md:grid-cols-2">
          <Field label="City or Region" error={errors?.location}>
            {(control) => (
              <input
                {...control}
                name="location"
                placeholder="e.g., Seattle, WA"
                defaultValue={fields?.location}
                className="field"
              />
            )}
          </Field>
          <Field label="Country" error={errors?.countryCode}>
            {(control) => (
              <select
                {...control}
                name="countryCode"
                autoComplete="country"
                defaultValue={fields?.countryCode ?? "US"}
                className="field w-full py-1.5 text-[14px]"
              >
                <CountryOptions />
              </select>
            )}
          </Field>
        </div>

        <Field label="Introduction" error={errors?.introduction}>
          {(control) => (
            <textarea
              {...control}
              name="introduction"
              defaultValue={fields?.introduction}
              placeholder="Tell us about your interest in adult development, what you're curious about, and something that might make us smile..."
              className="field h-32"
            />
          )}
        </Field>

        <Field label="How did you hear about Lume? (optional)" required={false} error={errors?.referralNote}>
          {(control) => (
            <input
              {...control}
              name="referralNote"
              defaultValue={fields?.referralNote}
              className="field"
            />
          )}
        </Field>

        <TurnstileWidget siteKey={loaderData.turnstileSiteKey} />

        <button type="submit" disabled={busy} className="btn disabled:opacity-60">
          {busy ? "Submitting..." : "Submit application"}
        </button>
      </Form>
    </div>
  );
}
