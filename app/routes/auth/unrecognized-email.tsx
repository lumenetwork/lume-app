import { Form, Link, redirect } from "react-router";

import { servicesContext } from "~/context";
import { getOwnApplicationStatus } from "~/lib/applications.server";
import type { Route } from "./+types/unrecognized-email";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Email Not Recognized" }];
}

/**
 * Where a verified sign-in lands when its email matches no member, archive record, invite or
 * application. Saying so only after sign-in keeps the sign-in form from revealing who's a member.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  if (!services.viewer) throw redirect("/sign-in");
  const access = await services.access();
  if (access.status !== "pending" || access.hasUnclaimedArchive) throw redirect(access.nextWelcomePath);
  if (await getOwnApplicationStatus(services.db(), services.viewer.userId)) throw redirect("/pending");
  return { email: services.viewer.email ?? "" };
}

export default function UnrecognizedEmail({ loaderData }: Route.ComponentProps) {
  const { email } = loaderData;
  return (
    <div className="container-narrow py-12">
      <h1 className="text-heading-1 font-medium text-brand-dark">We don&rsquo;t recognize that email</h1>
      <p className="mt-4 text-ink">
        <strong>{email}</strong> isn&rsquo;t a current Lume member&rsquo;s email, and it isn&rsquo;t
        in our records from before the relaunch either.
      </p>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
          <h2 className="text-heading-3 font-medium text-brand-dark">Used another email with Lume?</h2>
          <p className="mt-2 text-sm text-ink">
            We recognize returning members by the email they used before. Try that one, and
            we&rsquo;ll bring back your profile and history.
          </p>
          <Form method="post" action="/sign-out" className="mt-4">
            <input type="hidden" name="next" value="/sign-in" />
            <button type="submit" className="btn">
              Try another email
            </button>
          </Form>
        </section>

        <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
          <h2 className="text-heading-3 font-medium text-brand-dark">New to Lume?</h2>
          <p className="mt-2 text-sm text-ink">
            Apply to join with this email. Our stewards read every application and will email
            you once you&rsquo;re in.
          </p>
          <p className="mt-4">
            <Link to={`/sign-up?email=${encodeURIComponent(email)}`} draggable={false} className="btn no-underline">
              Apply to join
            </Link>
          </p>
        </section>
      </div>

      <p className="mt-8 text-sm text-muted">
        Not sure which applies? <Link to="/contact">Get in touch</Link> and we&rsquo;ll help.
      </p>
    </div>
  );
}
