import { data, Form, Link, redirect, useNavigation } from "react-router";

import { SignInForm } from "~/components/sign-in-form";
import { countries } from "~/content/countries";
import { servicesContext } from "~/context";
import {
  claimArchiveAccount,
  getUnclaimedArchiveByEmail,
  resolvePostSignIn,
  startSignInOrOtp,
} from "~/lib/auth.server";
import { getArchiveClaimPreview } from "~/lib/legacy-import.server";
import { mediaUrl } from "~/lib/media";
import { parseClaimForm } from "~/lib/onboarding";
import type { Route } from "./+types/claim";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Claim Your Account" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const url = new URL(request.url);
  const prefillEmail = url.searchParams.get("email") ?? "";

  if (!services.viewer) {
    return {
      mode: "signed_out" as const,
      googleEnabled: services.settings.googleSignInEnabled,
      turnstileSiteKey: services.settings.turnstileSiteKey,
      prefillEmail,
    };
  }

  const access = await services.access();
  if (access.status === "active" || access.status === "deactivated") {
    throw redirect(access.nextWelcomePath);
  }

  const archive = access.hasUnclaimedArchive
    ? await getUnclaimedArchiveByEmail(services.db(), services.viewer.email)
    : null;
  if (!archive) {
    const [application] = await services.db()<{ id: string }[]>`
      select id from public.applications
      where profile_id = ${services.viewer.userId} and status = 'pending'
      limit 1
    `;
    return {
      mode: "not_found" as const,
      email: services.viewer.email ?? "",
      hasApplication: Boolean(application),
    };
  }

  const preview = await getArchiveClaimPreview(services.db(), archive.id);

  return {
    mode: "claim_form" as const,
    archive,
    preview,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const form = await request.formData();

  if (!services.viewer) {
    const intent = String(form.get("intent") ?? "email");
    if (intent === "email") {
      const turnstile = await services.verifyTurnstile(form.get("cf-turnstile-response"), "auth");
      if (!turnstile.ok) {
        return data({ error: turnstile.error, sentTo: null }, { status: turnstile.status });
      }
    }
    const outcome = await startSignInOrOtp(request, form, services.supabase, {
      nextPath: "/claim",
    });
    if ("verifiedUser" in outcome) {
      const nextPath = await resolvePostSignIn(services.db(), outcome.verifiedUser, {
        claimIntent: true,
      });
      throw redirect(nextPath);
    }
    return outcome;
  }

  if (form.get("intent") === "use_different_email") {
    await services.supabase?.auth.signOut({ scope: "local" });
    throw redirect("/claim");
  }

  const parsed = parseClaimForm(form);
  if (!parsed.ok) {
    return data({ claimErrors: parsed.errors, fields: parsed.fields }, { status: 400 });
  }

  const result = await claimArchiveAccount(
    services.db(),
    { userId: services.viewer.userId, email: services.viewer.email ?? "" },
    parsed.value,
  );
  if (!result.ok) {
    return data({ claimError: result.error }, { status: 400 });
  }
  throw redirect("/dashboard");
}

export default function ClaimAccount({ loaderData, actionData }: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";

  if (loaderData.mode === "signed_out") {
    const actionError = actionData && "error" in actionData ? actionData.error : null;
    const sentTo = actionData && "sentTo" in actionData ? actionData.sentTo : null;

    return (
      <div className="container-narrow py-12">
        <h1 className="text-heading-1">Claim your Lume account</h1>
        <p className="mt-3 text-ink">
          If you have been part of Lume Network in the past, sign in with the email address from
          your earlier membership (or Google). Once verified, we will pull up your archived profile
          so you can review and activate it right away.
        </p>

        <div className="mt-8 border border-border-subtle bg-surface p-6">
          <SignInForm
            googleEnabled={loaderData.googleEnabled}
            turnstileSiteKey={loaderData.turnstileSiteKey}
            error={actionError}
            sentTo={sentTo}
            defaultEmail={loaderData.prefillEmail}
            submitLabel="Send verification link"
          />
        </div>

        <p className="mt-6 text-sm text-ink-muted">
          New to Lume Network? <Link to="/sign-up">Apply to join</Link>.
        </p>
      </div>
    );
  }

  if (loaderData.mode === "not_found") {
    const { email, hasApplication } = loaderData;
    return (
      <div className="container-narrow py-12">
        <h1 className="text-heading-1">We couldn’t find that email in our archive</h1>
        <p className="mt-3 text-ink">
          You’re signed in as <strong>{email}</strong>, but that address isn’t in Lume Network’s
          member archive. If you used a different email for your earlier membership, try that one.
        </p>
        <p className="mt-3 text-ink">
          {hasApplication
            ? "Your application with this email is already with our stewards for review."
            : "Or apply for a new membership with this email. Our stewards review applications regularly."}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-4">
          <Form method="post">
            <button
              type="submit"
              name="intent"
              value="use_different_email"
              disabled={busy}
              className="btn"
            >
              Try another email
            </button>
          </Form>
          {hasApplication ? (
            <Link to="/pending" className="btn btn-secondary">
              View your application
            </Link>
          ) : (
            <Link to="/sign-up" className="btn btn-secondary">
              Apply to join
            </Link>
          )}
        </div>
      </div>
    );
  }

  const { archive, preview } = loaderData;
  const claimErrors =
    actionData && "claimErrors" in actionData ? actionData.claimErrors : undefined;
  const fields = actionData && "fields" in actionData ? actionData.fields : undefined;
  const claimError = actionData && "claimError" in actionData ? actionData.claimError : null;
  const hasHistory =
    preview.connectionCount > 0 || preview.postCount > 0 || preview.resourceCount > 0;

  return (
    <div className="container-narrow py-12">
      <div className="flex flex-wrap items-center gap-4">
        {archive.avatarR2Key && (
          <img
            src={mediaUrl(archive.avatarR2Key)}
            alt={archive.displayName}
            className="h-16 w-16 rounded-full border border-border-subtle object-cover"
          />
        )}
        <div>
          <h1 className="text-heading-1">
            Welcome back, {archive.firstName || archive.displayName}!
          </h1>
          <p className="mt-2 text-ink">
            We recognize <strong>{archive.email}</strong> from Lume Network’s member archive. Review
            and update your details below to activate your account—everyone receives a complimentary
            year of membership during this relaunch.
          </p>
        </div>
      </div>

      {hasHistory && (
        <div className="mt-5 bg-surface-alt px-6 py-4 text-sm text-ink">
          <p className="font-bold">Ready to re-attach to your profile:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {preview.connectionCount > 0 && (
              <li>
                {preview.connectionCount} historical network{" "}
                {preview.connectionCount === 1 ? "connection" : "connections"}
                {preview.peerNames.length > 0 ? ` (including ${preview.peerNames.join(", ")})` : ""}
              </li>
            )}
            {preview.postCount > 0 && (
              <li>
                {preview.postCount} past forum {preview.postCount === 1 ? "post" : "posts"}
              </li>
            )}
            {preview.resourceCount > 0 && (
              <li>
                {preview.resourceCount} shared{" "}
                {preview.resourceCount === 1 ? "resource" : "resources"}
              </li>
            )}
          </ul>
        </div>
      )}

      <Form method="post" className="mt-8 space-y-5 border border-border-subtle bg-surface p-6">
        {claimError && (
          <p role="alert" className="form-error">
            {claimError}
          </p>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="claim-first" className="field-label">
              First Name
            </label>
            <input
              id="claim-first"
              name="firstName"
              required
              defaultValue={fields?.firstName ?? archive.firstName}
              className="field"
            />
            {claimErrors?.firstName && (
              <p className="field-error">{claimErrors.firstName}</p>
            )}
          </div>
          <div>
            <label htmlFor="claim-last" className="field-label">
              Last Name
            </label>
            <input
              id="claim-last"
              name="lastName"
              required
              defaultValue={fields?.lastName ?? archive.lastName}
              className="field"
            />
            {claimErrors?.lastName && (
              <p className="field-error">{claimErrors.lastName}</p>
            )}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="claim-location" className="field-label">
              City or Region
            </label>
            <input
              id="claim-location"
              name="location"
              required
              defaultValue={fields?.location ?? archive.location ?? ""}
              placeholder="e.g., Wellington, New Zealand"
              className="field"
            />
            {claimErrors?.location && (
              <p className="field-error">{claimErrors.location}</p>
            )}
          </div>
          <div>
            <label htmlFor="claim-country" className="field-label">
              Country
            </label>
            <select
              id="claim-country"
              name="countryCode"
              required
              defaultValue={fields?.countryCode ?? archive.countryCode ?? "US"}
              className="field"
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
          <label htmlFor="claim-short-bio" className="field-label">
            Short bio (for Directory card, max 200 characters)
          </label>
          <input
            id="claim-short-bio"
            name="shortBio"
            maxLength={200}
            defaultValue={fields?.shortBio ?? (archive.bio ? archive.bio.slice(0, 200) : "")}
            className="field"
          />
        </div>

        <div>
          <label htmlFor="claim-intro" className="field-label">
            About / Introduction
          </label>
          <textarea
            id="claim-intro"
            name="introduction"
            required
            defaultValue={fields?.introduction ?? archive.bio ?? ""}
            placeholder="What is alive in your adult development practice or inquiry right now?"
            className="field h-28"
          />
          {claimErrors?.introduction && (
            <p className="field-error">{claimErrors.introduction}</p>
          )}
        </div>

        <label className="flex items-start gap-2.5 text-sm text-ink">
          <input type="checkbox" name="agreed" required className="mt-1" />
          <span>
            I commit to holding expertise lightly, bringing curiosity and respect, and keeping Lume
            a welcoming, safe environment for personal growth and inquiry.
          </span>
        </label>
        {claimErrors?.agreed && <p className="field-error">{claimErrors.agreed}</p>}

        <button type="submit" disabled={busy} className="btn">
          {busy ? "Activating..." : "Activate my account"}
        </button>
      </Form>
    </div>
  );
}
