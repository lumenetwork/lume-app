import { Link } from "react-router";

import { servicesContext } from "~/context";
import { type ActivityHistorySummary, getActivityHistorySummary } from "~/lib/activity-history.server";
import { formatUpdateDate, networkUpdates } from "~/lib/network-updates";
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

  const [roles, history] = await Promise.all([getUserRoles(sql, userId), getActivityHistorySummary(sql, userId)]);

  return {
    displayName: profile?.displayName || profile?.firstName || services.viewer?.email || "Member",
    location: profile?.location ?? null,
    activationSource: profile?.activationSource ?? null,
    membershipEndsAt: period?.endsAt ? new Date(period.endsAt).toISOString().slice(0, 10) : null,
    roles,
    history,
  };
}

/** "3 forum posts", or null for none. */
function count(n: number, one: string, many: string): string | null {
  return n > 0 ? `${n} ${n === 1 ? one : many}` : null;
}

export default function MemberDashboard({ loaderData }: Route.ComponentProps) {
  const latestUpdate = networkUpdates[0];
  return (
    <div className="space-y-8">
      <section className="panel p-8">
        <h1 className="text-heading-1">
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
          <p className="mt-2 text-sm text-ink-muted">Roles: {loaderData.roles.join(", ")}</p>
        )}
      </section>

      {loaderData.history && <HistoryCard history={loaderData.history} />}

      <div className="grid gap-6 md:grid-cols-2">
        {latestUpdate && (
          <section className="panel p-6">
            <h2 className="text-heading-3">Updates</h2>
            <p className="mt-2 text-sm text-ink">
              <span className="text-ink-muted">{formatUpdateDate(latestUpdate.date)}:</span>{" "}
              {latestUpdate.title}
            </p>
            <p className="mt-4">
              <Link to="/network-updates" draggable={false} className="btn">
                See updates
              </Link>
            </p>
          </section>
        )}

        <section className="panel p-6">
          <h2 className="text-heading-3">Directory &amp; matching</h2>
          <p className="mt-2 text-sm text-ink">
            Browse active practitioners, filter by adult-development lineages or organizations, and
            discover peers exploring similar questions.
          </p>
          <p className="mt-4">
            <Link to="/directory" draggable={false} className="btn">
              Browse directory
            </Link>
          </p>
        </section>

        <section className="panel p-6">
          <h2 className="text-heading-3">Network Map</h2>
          <p className="mt-2 text-sm text-ink">
            Explore connections across Lume, log how you know peers (1–4 depth), and optionally
            overlay affiliated organizations.
          </p>
          <p className="mt-4">
            <Link to="/network" draggable={false} className="btn">
              Open Network Map
            </Link>
          </p>
        </section>

        <section className="panel p-6">
          <h2 className="text-heading-3">Invite a peer</h2>
          <p className="mt-2 text-sm text-ink">
            Members you invite receive a personal sign-up link that activates their account right
            away without waiting in the review queue.
          </p>
          <p className="mt-4">
            <Link to="/invites" draggable={false} className="btn">
              Manage invites
            </Link>
          </p>
        </section>

        <section className="panel p-6">
          <h2 className="text-heading-3">Profile &amp; preferences</h2>
          <p className="mt-2 text-sm text-ink">
            Update your bio, cropped avatar, Adult-Development Survey answers, organizations, and
            Postmark email notification preferences.
          </p>
          <p className="mt-4 flex flex-wrap gap-3">
            <Link to="/settings/profile" draggable={false} className="btn">
              Edit profile
            </Link>
            <Link
              to="/settings/account"
              draggable={false}
              className="btn btn-secondary btn-sm"
            >
              My settings
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}

/** For a member who claimed an archive record: what came back with it. */
function HistoryCard({ history }: { history: ActivityHistorySummary }) {
  const items = [
    count(history.connections, "connection", "connections"),
    count(history.posts, "forum post", "forum posts"),
    count(history.threads, "discussion started", "discussions started"),
    count(history.eventsHosted, "event hosted", "events hosted"),
    count(history.resources, "resource shared", "resources shared"),
  ].filter((item) => item !== null);
  const firstJoined = history.firstJoined ? `You first joined Lume in ${history.firstJoined}. ` : "";

  return (
    <section className="panel p-6">
      <h2 className="text-heading-3">Welcome back</h2>
      {items.length > 0 ? (
        <>
          <p className="mt-2 text-sm text-ink">
            {firstJoined}Your history from before the relaunch is back on your profile: {items.join(", ")}.
          </p>
          <p className="mt-4">
            <Link to="/my-activity-history" draggable={false} className="btn btn-secondary btn-sm">
              See your history
            </Link>
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-ink">
          {firstJoined}Your profile from before the relaunch is restored.
        </p>
      )}
    </section>
  );
}
