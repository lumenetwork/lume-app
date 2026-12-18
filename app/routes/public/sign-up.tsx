import { useId, useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";

import { EmailCodeStep } from "~/components/email-code-step";
import { TurnstileWidget } from "~/components/turnstile-widget";
import { countries } from "~/content/countries";
import { servicesContext, type RequestServices } from "~/context";
import {
  getUnclaimedArchiveByEmail,
  resolvePostSignIn,
  startSignInOrOtp,
} from "~/lib/auth.server";
import { parseColdApplicationForm } from "~/lib/onboarding";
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

  if (intent === "verify_otp") {
    const outcome = await startSignInOrOtp(request, form, services.supabase, services.recordAuthEvent);
    if ("verifiedUser" in outcome) {
      const nextPath = await resolvePostSignIn(services.db(), outcome.verifiedUser, {
        record: services.recordAuthEvent,
        notifyAdminOnApplication: async (name, email) => {
          await services.sendEmail({
            to: services.settings.contactEmail,
            subject: `New Lume membership application: ${name}`,
            textBody: `${name} (${email}) submitted a membership application and is waiting for admin review.`,
            stream: "outbound",
            tag: "application-received",
          });
        },
      });
      throw redirect(nextPath);
    }
    return outcome;
  }

  const turnstile = await services.verifyTurnstile(form.get("cf-turnstile-response"), "auth");

  // The code step's Resend: the form is already saved, so this only sends the email again.
  if (intent === "resend") {
    const email = normalizeEmail(form.get("email"));
    if (!email) return data({ error: "Enter a valid email address.", sentTo: null }, { status: 400 });
    if (!turnstile.ok) return data({ error: turnstile.error, sentTo: email }, { status: turnstile.status });
    const recognized = Boolean(await getUnclaimedArchiveByEmail(services.db(), email));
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

  const { firstName, lastName, email, location, countryCode, introduction, referralNote } =
    parsed.value;

  // Saved for a returning member too: their welcome steps open with what they wrote here.
  await services.db()`
    insert into public.application_drafts (
      email, first_name, last_name, location, country_code, introduction, referral_note
    )
    values (
      ${email}, ${firstName}, ${lastName}, ${location}, ${countryCode}, ${introduction}, ${referralNote}
    )
    on conflict (email) do update
    set first_name = excluded.first_name,
        last_name = excluded.last_name,
        location = excluded.location,
        country_code = excluded.country_code,
        introduction = excluded.introduction,
        referral_note = excluded.referral_note,
        expires_at = now() + interval '7 days'
  `;

  const recognized = Boolean(await getUnclaimedArchiveByEmail(services.db(), email));
  if (!recognized && services.viewer && services.viewer.email?.toLowerCase() === email) {
    const nextPath = await resolvePostSignIn(
      services.db(),
      { id: services.viewer.userId, email },
      {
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
      },
    );
    throw redirect(nextPath);
  }

  return sendCode(request, services, email, recognized);
}

/**
 * Sends the sign-in email that confirms an application or, for an email in the archive
 * (`recognized`), signs the returning member in.
 */
async function sendCode(request: Request, services: RequestServices, email: string, recognized: boolean) {
  const recognizedArchiveEmail = recognized ? email : null;
  const otpForm = new FormData();
  otpForm.set("intent", "email");
  otpForm.set("email", email);
  const sent = await startSignInOrOtp(request, otpForm, services.supabase, services.recordAuthEvent);
  if ("verifiedUser" in sent) throw new Error("Sending a sign-in email can't verify a user.");
  if (!("sendId" in sent.data)) return sent;
  return data({ sentTo: email, sendId: sent.data.sendId, recognizedArchiveEmail });
}

function Label({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[15px] font-bold text-muted">
      {children} <span className="text-red-600">*</span>
    </label>
  );
}

export default function SignUp({ loaderData, actionData }: Route.ComponentProps) {
  const id = useId();
  const busy = useNavigation().state !== "idle";

  const sentTo = actionData && "sentTo" in actionData ? actionData.sentTo : null;
  const recognizedArchiveEmail =
    actionData && "recognizedArchiveEmail" in actionData ? actionData.recognizedArchiveEmail : null;
  const formError = actionData && "formError" in actionData ? actionData.formError : null;
  const otpError = actionData && "error" in actionData ? actionData.error : null;
  const errors = actionData && "errors" in actionData ? actionData.errors : undefined;
  const fields = actionData && "fields" in actionData ? actionData.fields : undefined;

  // The code step stays up, with its heading, through a wrong code or a failed resend, which
  // return no `sendId`; each email sent shows it again.
  const sendId = actionData && "sendId" in actionData ? actionData.sendId : null;
  const [codeStep, setCodeStep] = useState(
    sentTo ? { sendId, sentTo, recognized: Boolean(recognizedArchiveEmail) } : null,
  );
  if (sendId && sentTo && sendId !== codeStep?.sendId) {
    setCodeStep({ sendId, sentTo, recognized: Boolean(recognizedArchiveEmail) });
  }

  if (codeStep) {
    return (
      <div className="container-narrow py-12">
        <h1 className="text-heading-1 font-medium text-brand-dark">
          {codeStep.recognized ? "We recognize your email" : "Confirm your email to finish applying"}
        </h1>

        {otpError && (
          <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
            {otpError}
          </p>
        )}

        <div className="mt-6 rounded-md border border-[#e3e3e3] bg-white p-6">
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
        </div>
      </div>
    );
  }

  return (
    <div className="container-narrow pt-2.5 pb-12">
      <h1 className="mt-4 mb-3 text-heading-1 font-medium text-brand-dark">Join Lume Network</h1>
      <p className="mb-8 text-ink">
        Were you a member before the relaunch? <Link to="/sign-in">Sign in</Link> with the email
        you used then and we&rsquo;ll bring back your account&mdash;no application needed.
      </p>

      {(formError || otpError) && (
        <p role="alert" className="mb-6 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          {formError ?? otpError}
        </p>
      )}

      <Form method="post" className="space-y-6">
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <Label htmlFor={`${id}-first`}>First Name</Label>
            <input
              id={`${id}-first`}
              name="firstName"
              autoComplete="given-name"
              required
              defaultValue={fields?.firstName}
              className="field"
            />
            {errors?.firstName && <p className="mt-1 text-sm text-red-700">{errors.firstName}</p>}
          </div>
          <div>
            <Label htmlFor={`${id}-last`}>Last Name</Label>
            <input
              id={`${id}-last`}
              name="lastName"
              autoComplete="family-name"
              required
              defaultValue={fields?.lastName}
              className="field"
            />
            {errors?.lastName && <p className="mt-1 text-sm text-red-700">{errors.lastName}</p>}
          </div>
        </div>

        <div>
          <Label htmlFor={`${id}-email`}>Email</Label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={fields?.email ?? loaderData.prefillEmail}
            className="field"
          />
          {errors?.email && <p className="mt-1 text-sm text-red-700">{errors.email}</p>}
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <Label htmlFor={`${id}-location`}>City or Region</Label>
            <input
              id={`${id}-location`}
              name="location"
              required
              placeholder="e.g., Seattle, WA"
              defaultValue={fields?.location}
              className="field"
            />
            {errors?.location && <p className="mt-1 text-sm text-red-700">{errors.location}</p>}
          </div>
          <div>
            <Label htmlFor={`${id}-country`}>Country</Label>
            <select
              id={`${id}-country`}
              name="countryCode"
              required
              autoComplete="country"
              defaultValue={fields?.countryCode ?? "US"}
              className="field w-full py-1.5 text-[14px]"
            >
              {countries.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <Label htmlFor={`${id}-introduction`}>Introduction</Label>
          <textarea
            id={`${id}-introduction`}
            name="introduction"
            required
            defaultValue={fields?.introduction}
            placeholder="Tell us about your interest in adult development, what you're curious about, and something that might make us smile..."
            className="field h-32"
          />
          {errors?.introduction && (
            <p className="mt-1 text-sm text-red-700">{errors.introduction}</p>
          )}
        </div>

        <div>
          <label htmlFor={`${id}-referral`} className="mb-1 block text-[15px] font-bold text-muted">
            How did you hear about Lume? (optional)
          </label>
          <input
            id={`${id}-referral`}
            name="referralNote"
            defaultValue={fields?.referralNote}
            className="field"
          />
        </div>

        <TurnstileWidget siteKey={loaderData.turnstileSiteKey} />

        <button type="submit" disabled={busy} className="btn disabled:opacity-60">
          {busy ? "Submitting..." : "Submit application"}
        </button>
      </Form>
    </div>
  );
}
