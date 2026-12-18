import { Form, Link, redirect } from "react-router";

import { servicesContext } from "~/context";
import { getOwnApplicationStatus } from "~/lib/applications.server";
import type { Route } from "./+types/pending";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Application Received" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  if (!services.viewer) throw redirect("/sign-in");
  const access = await services.access();
  if (access.hasUnclaimedArchive) throw redirect("/claim");
  if (access.status === "active") throw redirect(access.nextWelcomePath);
  if (access.status === "deactivated") throw redirect("/deactivated");

  const applicationStatus = await getOwnApplicationStatus(services.db(), services.viewer.userId);
  // Without an application, there's nothing under review: the email matched no one.
  if (!applicationStatus) throw redirect("/unrecognized-email");
  return {
    email: services.viewer.email,
    declined: applicationStatus === "declined",
    contactEmail: services.settings.contactEmail,
  };
}

export default function PendingApplication({ loaderData }: Route.ComponentProps) {
  return (
    <div className="container-narrow py-12">
      {loaderData.declined ? (
        <>
          <h1 className="text-heading-1 font-medium text-brand-dark">Application not approved</h1>
          <p className="mt-4 text-ink">
            Thank you for applying to join Lume Network{loaderData.email ? ` (${loaderData.email})` : ""}.
            Our stewards weren't able to approve your application. If you have questions, write to{" "}
            <a href={`mailto:${loaderData.contactEmail}`}>{loaderData.contactEmail}</a>.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-heading-1 font-medium text-brand-dark">Application under review</h1>
          <p className="mt-4 text-ink">
            Thank you for applying to join Lume Network{loaderData.email ? ` (${loaderData.email})` : ""}.
            Our stewards review applications regularly and will email you as soon as your account is
            activated.
          </p>
        </>
      )}
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Link to="/" draggable={false} className="btn no-underline">
          Back to home
        </Link>
        <Form method="post" action="/sign-out">
          <button type="submit" className="cursor-pointer text-sm text-muted underline">
            Sign out
          </button>
        </Form>
      </div>
    </div>
  );
}
