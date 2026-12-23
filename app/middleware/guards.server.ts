/** Who may open a page. A route lists one of these as its middleware, so its loader and action never run for anyone else. */
import { redirect, type MiddlewareFunction, type RouterContextProvider } from "react-router";

import { servicesContext } from "~/context";
import { notFound } from "~/lib/not-found";

/**
 * The request's services, database and signed-in account, for a loader or action behind sign-in.
 * Sends anyone signed out to sign in.
 */
export function signedIn(context: Readonly<RouterContextProvider>) {
  const services = context.get(servicesContext);
  if (!services.viewer) throw redirect("/sign-in");
  return { services, sql: services.db(), viewerId: services.viewer.userId, email: services.viewer.email };
}

/**
 * Lets in active members, still in the welcome steps or not. Anyone else goes to the page for where
 * they stand: a deactivated account, an archive record to claim, or an application under review.
 */
export const requireActiveMember: MiddlewareFunction<Response> = async ({ context }) => {
  const access = await signedIn(context).services.access();
  if (access.status !== "active" || access.hasUnclaimedArchive) throw redirect(access.nextWelcomePath);
};

/** Lets in active members who've finished the welcome steps, and sends others on to what's next for them. */
export const requireOnboardedMember: MiddlewareFunction<Response> = async ({ context }) => {
  const { nextWelcomePath } = await signedIn(context).services.access();
  if (nextWelcomePath !== "/dashboard") throw redirect(nextWelcomePath);
};

/** Lets in Admins. Everyone else gets a 404, so the admin pages aren't advertised. */
export const requireAdmin: MiddlewareFunction<Response> = async ({ context }) => {
  if (!(await signedIn(context).services.access()).isAdmin) throw notFound();
};
