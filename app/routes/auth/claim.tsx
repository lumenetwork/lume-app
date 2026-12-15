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
  if (!access.hasUnclaimedArchive) {
    throw redirect(access.nextWelcomePath);
  }

  const archive = await getUnclaimedArchiveByEmail(services.db(), services.viewer.email);
  if (!archive) {
    throw redirect(access.nextWelcomePath);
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
      const nextPath = await resolvePostSignIn(services.db(), outcome.verifiedUser);
      throw redirect(nextPath);
    }
    return outcome;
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
        <h1 className="text-heading-1 font-medium text-brand-dark">Claim your Lume account</h1>
        <p className="mt-3 text-ink">
          If you have been part of Lume Network in the past, sign in with the email address from
          your earlier membership (or Google). Once verified, we will pull up your archived profile
          so you can review and activate it right away.
        </p>

        <div className="mt-8 rounded-md border border-[#e3e3e3] bg-white p-6">
          <SignInForm
            googleEnabled={loaderData.googleEnabled}
            turnstileSiteKey={loaderData.turnstileSiteKey}
            error={actionError}
            sentTo={sentTo}
            defaultEmail={loaderData.prefillEmail}
            submitLabel="Send verification link"
          />
        </div>

        <p className="mt-6 text-sm text-muted">
          New to Lume Network? <Link to="/sign-up">Apply to join</Link>.
        </p>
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
            className="h-16 w-16 rounded-full border border-[#e3e3e3] object-cover"
          />
        )}
        <div>
          <h1 className="text-heading-1 font-medium text-brand-dark">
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
        <div className="mt-5 rounded-md border border-[#d6e4dc] bg-[#f7faf8] px-5 py-4 text-sm text-ink">
          <p className="font-bold text-brand-dark">Ready to re-attach to your profile:</p>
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

      <Form method="post" className="mt-8 space-y-5 rounded-md border border-[#e3e3e3] bg-white p-6">
        {claimError && (
          <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
            {claimError}
          </p>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="claim-first" className="mb-1 block text-sm font-bold text-muted">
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
              <p className="mt-1 text-sm text-red-700">{claimErrors.firstName}</p>
            )}
          </div>
          <div>
            <label htmlFor="claim-last" className="mb-1 block text-sm font-bold text-muted">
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
              <p className="mt-1 text-sm text-red-700">{claimErrors.lastName}</p>
            )}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="claim-location" className="mb-1 block text-sm font-bold text-muted">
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
              <p className="mt-1 text-sm text-red-700">{claimErrors.location}</p>
            )}
          </div>
          <div>
            <label htmlFor="claim-country" className="mb-1 block text-sm font-bold text-muted">
              Country
            </label>
            <select
              id="claim-country"
              name="countryCode"
              required
              defaultValue={fields?.countryCode ?? archive.countryCode ?? "US"}
              className="field py-1.5 text-[14px]"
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
          <label htmlFor="claim-short-bio" className="mb-1 block text-sm font-bold text-muted">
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
          <label htmlFor="claim-intro" className="mb-1 block text-sm font-bold text-muted">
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
            <p className="mt-1 text-sm text-red-700">{claimErrors.introduction}</p>
          )}
        </div>

        <label className="flex items-start gap-2.5 text-sm text-ink">
          <input type="checkbox" name="agreed" required className="mt-1" />
          <span>
            I commit to holding expertise lightly, bringing curiosity and respect, and keeping Lume
            a welcoming, safe environment for personal growth and inquiry.
          </span>
        </label>
        {claimErrors?.agreed && <p className="text-sm text-red-700">{claimErrors.agreed}</p>}

        <button type="submit" disabled={busy} className="btn disabled:opacity-60">
          {busy ? "Activating..." : "Activate my account"}
        </button>
      </Form>
    </div>
  );
}
