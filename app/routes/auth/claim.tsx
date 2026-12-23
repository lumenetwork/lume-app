import { useEffect, useRef } from "react";
import { redirect } from "react-router";

import { servicesContext } from "~/context";
import { claimArchiveForUser } from "~/lib/archive-claim.server";
import { normalizeEmail } from "~/lib/validation";
import { getViewerAccess } from "~/lib/viewer-access.server";
import type { Route } from "./+types/claim";

/**
 * The link in outreach to archived members. Sign-in claims an archive record by itself, so this
 * only counts the visit and moves on: signed out to `/sign-in` (with `?email=` carried over),
 * signed in to wherever the member goes next.
 *
 * The GET only renders a page that posts back here; the POST records the visit in `auth_events`
 * and redirects. Email security scanners fetch links but don't submit forms, so only people's
 * clicks are counted.
 *
 * A signed-in member whose archive record is still unclaimed lands here too, sent by the
 * members' area: their sign-in predates claiming at sign-in, or the record was imported after
 * it. The POST claims it for them.
 */
export function loader({ request }: Route.LoaderArgs) {
  return { email: normalizeEmail(new URL(request.url).searchParams.get("email")) };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const email = normalizeEmail((await request.formData()).get("email"));

  if (services.viewer) {
    const viewer = services.viewer;
    const before = await services.access();
    if (before.hasUnclaimedArchive) {
      const { claimed } = await claimArchiveForUser(services.db(), viewer);
      await services.recordAuthEvent({
        kind: "claim",
        outcome: claimed ? "succeeded" : "failed",
        email: viewer.email,
        userId: viewer.userId,
        detail: claimed ? null : "not_claimable",
      });
      // `/welcome` goes on to the first unfinished welcome step, or the dashboard.
      if (claimed) throw redirect("/welcome", 303);
      // Someone else claimed the record meanwhile. Were it somehow still unclaimed, its path
      // would lead back here, so stop instead.
      const after = await getViewerAccess(services.db(), viewer);
      if (after.hasUnclaimedArchive) {
        throw new Response("We couldn't restore your earlier membership. Please contact us.", { status: 409 });
      }
      throw redirect(after.nextWelcomePath, 303);
    }
    throw redirect(before.nextWelcomePath, 303);
  }

  await services.recordAuthEvent({ kind: "claim_link", outcome: "succeeded", email });
  throw redirect(email ? `/sign-in?email=${encodeURIComponent(email)}` : "/sign-in", 303);
}

export function meta() {
  return [{ title: "Welcome back | Lume Network" }, { name: "robots", content: "noindex" }];
}

export default function Claim({ loaderData }: Route.ComponentProps) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.submit();
  }, []);

  return (
    <main className="container-narrow py-24 text-center">
      <p className="text-heading-3 font-medium text-brand-dark">Welcome back to Lume…</p>
      {/* A plain form, not React Router's, so the POST is a full page load. */}
      <form ref={form} method="post" action="/claim" className="mt-6">
        {loaderData.email ? <input type="hidden" name="email" value={loaderData.email} /> : null}
        <noscript>
          <button type="submit" className="btn">
            Continue
          </button>
        </noscript>
      </form>
    </main>
  );
}
