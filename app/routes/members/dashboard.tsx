import { Link } from "react-router";

import { servicesContext } from "~/context";
import { getUserRoles } from "~/lib/roles.server";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/dashboard";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Dashboard" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const userId = services.viewer!.userId;
  const sql = services.db();

  const [profile] = await sql<{
    displayName: string;
    firstName: string;
    location: string | null;
    activationSource: string | null;
  }[]>`
    select display_name as "displayName",
           first_name as "firstName",
           location,
           activation_source as "activationSource"
    from public.profiles
    where id = ${userId}
    limit 1
  `;

  const [period] = await sql<{ endsAt: Date; kind: string }[]>`
    select ends_at as "endsAt", kind
    from public.membership_periods
    where profile_id = ${userId}
    order by ends_at desc
    limit 1
  `;

  const roles = await getUserRoles(sql, userId);

  return {
    displayName: profile?.displayName || profile?.firstName || services.viewer?.email || "Member",
    location: profile?.location ?? null,
    activationSource: profile?.activationSource ?? null,
    membershipEndsAt: period?.endsAt ? new Date(period.endsAt).toISOString().slice(0, 10) : null,
    roles,
  };
}

export default function MemberDashboard({ loaderData }: Route.ComponentProps) {
  return (
    <div className="space-y-8">
      <section className="rounded-md border border-[#e3e3e3] bg-white p-8">
        <h1 className="text-heading-1 font-medium text-brand-dark">
          Welcome, {loaderData.displayName}
        </h1>
        <p className="mt-2 text-ink">
          Your Lume Network account is active.
          {loaderData.membershipEndsAt && (
            <>
              {" "}
              Complimentary relaunch membership active through{" "}
              <strong>{loaderData.membershipEndsAt}</strong>.
            </>
          )}
        </p>
        {loaderData.roles.length > 0 && (
          <p className="mt-2 text-sm text-muted">Roles: {loaderData.roles.join(", ")}</p>
        )}
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
          <h2 className="text-heading-3 font-medium text-brand-dark">Invite a peer</h2>
          <p className="mt-2 text-sm text-ink">
            Members you invite receive a personal sign-up link that activates their account right
            away without waiting in the review queue.
          </p>
          <p className="mt-4">
            <Link to="/invites" className="btn no-underline">
              Manage invites
            </Link>
          </p>
        </section>

        <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
          <h2 className="text-heading-3 font-medium text-brand-dark">Email & account settings</h2>
          <p className="mt-2 text-sm text-ink">
            Choose which Postmark notification and newsletter streams reach your inbox, or manage
            your account status.
          </p>
          <p className="mt-4">
            <Link to="/settings/account" className="btn no-underline">
              Account settings
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
