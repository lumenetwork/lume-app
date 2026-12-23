import { Form, Link, redirect } from "react-router";

import { AccountPage } from "~/components/account-page";
import { getOwnApplicationStatus } from "~/lib/applications.server";
import { signedIn } from "~/middleware/guards.server";
import type { Route } from "./+types/pending";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Application Received" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const { services, sql, viewerId, email } = signedIn(context);
  const access = await services.access();
  if (access.hasUnclaimedArchive) throw redirect("/claim");
  if (access.status === "active") throw redirect(access.nextWelcomePath);
  if (access.status === "deactivated") throw redirect("/deactivated");

  const applicationStatus = await getOwnApplicationStatus(sql, viewerId);
  // Without an application, there's nothing under review: the email matched no one.
  if (!applicationStatus) throw redirect("/unrecognized-email");
  return {
    email,
    declined: applicationStatus === "declined",
    contactEmail: services.settings.contactEmail,
  };
}

export default function PendingApplication({ loaderData }: Route.ComponentProps) {
  const { email, declined, contactEmail } = loaderData;
  return (
    <AccountPage title={declined ? "Application not approved" : "Application under review"}>
      <p className="mt-4 text-ink">
        Thank you for applying to join Lume Network{email ? ` (${email})` : ""}.{" "}
        {declined ? (
          <>
            Our stewards weren't able to approve your application. If you have questions, write to{" "}
            <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
          </>
        ) : (
          "Our stewards review applications regularly and will email you as soon as your account is activated."
        )}
      </p>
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
    </AccountPage>
  );
}
