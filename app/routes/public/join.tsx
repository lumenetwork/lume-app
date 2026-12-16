import { data, Link, redirect } from "react-router";

import { SignInForm } from "~/components/sign-in-form";
import { servicesContext } from "~/context";
import { resolvePostSignIn, startSignInOrOtp } from "~/lib/auth.server";
import {
  clearInviteCookie,
  getValidInviteByCode,
  readInviteCookie,
  serializeInviteCookie,
} from "~/lib/invites.server";
import type { Route } from "./+types/join";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Accept Invitation" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const url = new URL(request.url);
  const queryCode = url.searchParams.get("invite");
  const cookieCode = readInviteCookie(request);
  const code = queryCode ?? cookieCode;

  let invite = null;
  if (code) {
    try {
      invite = await getValidInviteByCode(services.db(), code);
    } catch {
      invite = null;
    }
  }

  if (services.viewer) {
    if (invite) {
      const nextPath = await resolvePostSignIn(
        services.db(),
        { id: services.viewer.userId, email: services.viewer.email },
        { inviteCode: invite.code },
      );
      throw redirect(nextPath, {
        headers: { "Set-Cookie": clearInviteCookie(request.url) },
      });
    }
    const access = await services.access();
    throw redirect(access.nextWelcomePath);
  }

  const headers = new Headers();
  if (invite) {
    headers.set("Set-Cookie", serializeInviteCookie(invite.code, request.url));
  }

  return data(
    {
      invite,
      hadInvalidCode: Boolean(queryCode && !invite),
      googleEnabled: services.settings.googleSignInEnabled,
      turnstileSiteKey: services.settings.turnstileSiteKey,
    },
    { headers },
  );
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

  const inviteCode = readInviteCookie(request);
  const outcome = await startSignInOrOtp(request, form, services.supabase, {
    nextPath: "/welcome/agreements",
  });
  if ("verifiedUser" in outcome) {
    const nextPath = await resolvePostSignIn(services.db(), outcome.verifiedUser, {
      inviteCode,
    });
    throw redirect(nextPath, {
      headers: { "Set-Cookie": clearInviteCookie(request.url) },
    });
  }
  return outcome;
}

export default function JoinByInvite({ loaderData, actionData }: Route.ComponentProps) {
  const actionError = actionData && "error" in actionData ? actionData.error : null;
  const sentTo = actionData && "sentTo" in actionData ? actionData.sentTo : null;

  if (!loaderData.invite) {
    return (
      <div className="container-narrow py-12">
        <h1 className="text-heading-1">
          {loaderData.hadInvalidCode ? "This invitation isn't active" : "Join by invitation"}
        </h1>
        <p className="mt-3 text-ink">
          {loaderData.hadInvalidCode
            ? "That invite link may have expired, been revoked, or already been used."
            : "Open the unique invitation URL shared by a Lume member, or apply directly below."}
        </p>
        <div className="mt-6 flex flex-wrap gap-4">
          <Link to="/sign-up" className="btn">
            Apply to join
          </Link>
          <Link to="/sign-in" className="btn btn-secondary">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container-narrow py-12">
      <h1 className="text-heading-1">
        You’re invited to Lume Network
      </h1>
      <p className="mt-3 text-ink">
        <strong>{loaderData.invite.inviterName}</strong> invited you to join Lume Network.
      </p>
      {loaderData.invite.note && (
        <blockquote className="mt-4 bg-surface-alt px-6 py-4 text-ink">
          “{loaderData.invite.note}”
        </blockquote>
      )}

      <div className="mt-8 border border-border-subtle bg-surface p-6">
        <SignInForm
          googleEnabled={loaderData.googleEnabled}
          turnstileSiteKey={loaderData.turnstileSiteKey}
          error={actionError}
          sentTo={sentTo}
          submitLabel="Accept invite & send sign-in link"
        />
      </div>
    </div>
  );
}
