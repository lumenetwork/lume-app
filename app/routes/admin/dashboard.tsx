import { Link } from "react-router";

import { servicesContext } from "~/context";
import { getAdminCounts } from "~/lib/applications.server";
import { requireAdmin } from "~/middleware/services.server";
import type { Route } from "./+types/dashboard";

export const middleware: Route.MiddlewareFunction[] = [requireAdmin];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Admin" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  return { counts: await getAdminCounts(services.db()) };
}

export default function AdminDashboard({ loaderData }: Route.ComponentProps) {
  const { counts } = loaderData;
  return (
    <div className="space-y-8">
      <section className="bg-surface-alt p-8">
        <h1 className="text-heading-1">Admin</h1>
        <p className="mt-2 text-ink">Review membership applications and keep an eye on who's joining.</p>
      </section>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="bg-surface-alt p-6">
          <h2 className="text-heading-3">Applications waiting</h2>
          <p className="mt-2 text-heading-1">{counts.pendingApplications}</p>
          <p className="mt-4">
            <Link to="/admin/applications" className="btn">
              Review applications
            </Link>
          </p>
        </section>
        <section className="bg-surface-alt p-6">
          <h2 className="text-heading-3">Active members</h2>
          <p className="mt-2 text-heading-1">{counts.activeMembers}</p>
        </section>
        <section className="bg-surface-alt p-6">
          <h2 className="text-heading-3">Joined in the last 30 days</h2>
          <p className="mt-2 text-heading-1">{counts.joinedLast30Days}</p>
        </section>
      </div>
    </div>
  );
}
