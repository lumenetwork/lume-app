import { Form, Link, redirect } from "react-router";

import { servicesContext } from "~/context";
import type { Route } from "./+types/deactivated";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Account Deactivated" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  if (!services.viewer) throw redirect("/sign-in");
  const access = await services.access();
  if (access.status === "active") throw redirect(access.nextWelcomePath);
  if (access.status === "pending") throw redirect("/pending");
  return { email: services.viewer.email };
}

export default function DeactivatedAccount({ loaderData }: Route.ComponentProps) {
  return (
    <div className="container-narrow py-12">
      <h1 className="text-heading-1 font-medium text-brand-dark">Account deactivated</h1>
      <p className="mt-4 text-ink">
        This Lume Network account{loaderData.email ? ` (${loaderData.email})` : ""} has been
        deactivated. Your historical contributions are preserved, and an Admin can reactivate your
        access anytime if you write to us via the <Link to="/contact">Contact page</Link>.
      </p>
      <div className="mt-8">
        <Form method="post" action="/sign-out">
          <button type="submit" className="btn">
            Sign out
          </button>
        </Form>
      </div>
    </div>
  );
}
