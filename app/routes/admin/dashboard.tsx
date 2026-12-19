import { Link } from "react-router";

import { servicesContext } from "~/context";
import { getAdminCounts } from "~/lib/applications.server";
import { listRecentContactSubmissions } from "~/lib/contact.server";
import { requireAdmin } from "~/middleware/services.server";
import type { Route } from "./+types/dashboard";

export const middleware: Route.MiddlewareFunction[] = [requireAdmin];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Admin" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const sql = context.get(servicesContext).db();
  const [counts, contacts] = await Promise.all([getAdminCounts(sql), listRecentContactSubmissions(sql)]);
  return { counts, contacts };
}

export default function AdminDashboard({ loaderData }: Route.ComponentProps) {
  const { counts, contacts } = loaderData;

  return (
    <div className="space-y-8">
      <section className="bg-surface-alt p-8">
        <h1 className="text-heading-1">Admin</h1>
        <p className="mt-2 text-ink">Review membership applications and keep an eye on who's joining.</p>
        <p className="mt-4 flex flex-wrap gap-3">
          <Link to="/admin/admins" draggable={false} className="btn btn-secondary btn-sm">
            Manage Admins
          </Link>
          <Link to="/admin/sign-ins" draggable={false} className="btn btn-secondary btn-sm">
            Sign-in activity
          </Link>
        </p>
      </section>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="bg-surface-alt p-6">
          <h2 className="text-heading-3">Applications waiting</h2>
          <p className="mt-2 text-heading-1">{counts.pendingApplications}</p>
          <p className="mt-4">
            <Link to="/admin/applications" draggable={false} className="btn">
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

      <section className="bg-surface-alt p-6">
        <h2 className="text-heading-3">Contact form messages</h2>
        <p className="mt-2 text-sm text-ink">
          The newest messages from the public Contact page. Each is also emailed to the team; one marked
          "Not emailed" reached only this list, so reply to it from here.
        </p>
        {contacts.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">No messages yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border-subtle">
            {contacts.map((c) => (
              <li key={c.id} className="space-y-2 py-4 text-sm">
                <p className="text-ink">
                  <span className="font-medium">{c.name}</span> ·{" "}
                  <a href={`mailto:${c.email}`} className="link">
                    {c.email}
                  </a>
                  {c.phone ? ` · ${c.phone}` : ""} · {c.date}{" "}
                  {!c.emailed && <span className="tag tag-highlight">Not emailed</span>}
                </p>
                <p className="whitespace-pre-line text-ink">{c.message}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
