import { data, Link, redirect } from "react-router";

import { SignInForm } from "~/components/sign-in-form";
import { servicesContext } from "~/context";
import { resolvePostSignIn } from "~/lib/auth.server";
import {
  clearInviteCookie,
  getValidInviteByCode,
  readInviteCookie,
  serializeInviteCookie,
} from "~/lib/invites.server";
import { signInFormAction } from "~/lib/sign-in.server";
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

// The invite cookie the loader set travels with the sign-in, by link or by code.
export async function action({ request, context }: Route.ActionArgs) {
  return signInFormAction(request, context.get(servicesContext));
}

export default function JoinByInvite({ loaderData, actionData }: Route.ComponentProps) {
  const actionError = actionData && "error" in actionData ? actionData.error : null;
  const sentTo = actionData && "sentTo" in actionData ? actionData.sentTo : null;
  const sendId = actionData && "sendId" in actionData ? actionData.sendId : null;

  if (!loaderData.invite) {
    return (
      <div className="container-narrow py-12">
        <h1 className="text-heading-1 font-medium text-brand-dark">
          {loaderData.hadInvalidCode ? "This invitation isn't active" : "Join by invitation"}
        </h1>
        <p className="mt-3 text-ink">
          {loaderData.hadInvalidCode
            ? "That invite link may have expired, been revoked, or already been used."
            : "Open the unique invitation URL shared by a Lume member, or apply directly below."}
        </p>
        <div className="mt-6 flex flex-wrap gap-4">
          <Link to="/sign-up" draggable={false} className="btn no-underline">
            Apply to join
          </Link>
          <Link to="/sign-in" draggable={false} className="btn no-underline">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container-narrow py-12">
      <h1 className="text-heading-1 font-medium text-brand-dark">
        You’re invited to Lume Network
      </h1>
      <p className="mt-3 text-ink">
        <strong>{loaderData.invite.inviterName}</strong> invited you to join Lume Network.
      </p>
      {loaderData.invite.note && (
        <blockquote className="mt-4 rounded-md border-l-4 border-brand bg-[#f8f9f7] px-4 py-3 text-ink italic">
          “{loaderData.invite.note}”
        </blockquote>
      )}

      <div className="mt-8 rounded-md border border-[#e3e3e3] bg-white p-6">
        <SignInForm
          googleEnabled={loaderData.googleEnabled}
          turnstileSiteKey={loaderData.turnstileSiteKey}
          error={actionError}
          sentTo={sentTo}
          sendId={sendId}
          submitLabel="Accept invite & send sign-in link"
        />
      </div>
    </div>
  );
}
