import { redirect } from "react-router";

import { servicesContext } from "~/context";
import { resolvePostSignIn } from "~/lib/auth.server";
import { clearInviteCookie, readInviteCookie } from "~/lib/invites.server";
import type { Route } from "./+types/auth-callback";

/**
 * OAuth and email magic-link callback. Exchanges the one-time code for a Supabase session,
 * resolves claiming/invites/pending-applications/onboarding, and clears any consumed invite cookie.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) throw redirect("/sign-in?error=link");

  const services = context.get(servicesContext);
  if (!services.supabase) throw redirect("/sign-in?error=link");

  const { data, error } = await services.supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) throw redirect("/sign-in?error=link");

  const inviteCode = readInviteCookie(request);
  const nextPath = await resolvePostSignIn(services.db(), data.user, {
    claimIntent: url.searchParams.get("next") === "/claim",
    inviteCode,
    notifyAdminOnApplication: async (name, applicantEmail) => {
      await services.sendEmail({
        to: services.settings.contactEmail,
        subject: `New Lume membership application: ${name}`,
        textBody: `${name} (${applicantEmail}) submitted a membership application and is waiting for admin review.`,
        stream: "account-events",
        tag: "application-received",
      });
    },
  });

  const headers = new Headers();
  if (inviteCode) headers.set("Set-Cookie", clearInviteCookie(request.url));

  throw redirect(nextPath, { headers });
}
