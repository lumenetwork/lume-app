import { Link } from "react-router";

import { GearIcon } from "~/components/gear-icon";
import { servicesContext } from "~/context";
import { initialsOf } from "~/lib/initials";
import { mediaUrl } from "~/lib/media";
import { formatUpdateDate, networkUpdates } from "~/lib/network-updates";
import { listRecentArrivals, type RecentArrival } from "~/lib/recent-arrivals.server";
import { getUserRoles } from "~/lib/roles.server";
import { getViewerZone } from "~/lib/viewer-zone.server";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/dashboard";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Dashboard" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const userId = services.viewer!.userId;
  const sql = services.db();

  const [profile] = await sql<{
    displayName: string;
    firstName: string;
    location: string | null;
    activationSource: string | null;
    joinedAt: Date | null;
    returning: boolean;
  }[]>`
    select display_name as "displayName",
           first_name as "firstName",
           location,
           activation_source as "activationSource",
           joined_at as "joinedAt",
           exists (select 1 from public.user_archive where claimed_by_user_id = p.id) as returning
    from public.profiles p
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
  const { zone } = await getViewerZone(sql, userId, request.headers.get("Cookie"));
  const recentArrivals = await listRecentArrivals(sql, zone);

  return {
    recentArrivals,
    displayName: profile?.displayName || profile?.firstName || services.viewer?.email || "Member",
    location: profile?.location ?? null,
    activationSource: profile?.activationSource ?? null,
    membershipEndsAt: period?.endsAt ? new Date(period.endsAt).toISOString().slice(0, 10) : null,
    roles,
    returning: profile?.returning ?? false,
    firstJoinedYear: profile?.joinedAt ? new Date(profile.joinedAt).toISOString().slice(0, 4) : null,
  };
}

export default function MemberDashboard({ loaderData }: Route.ComponentProps) {
  const latestUpdate = networkUpdates[0];
  return (
    <div className="space-y-8">
      <section className="panel p-8">
        <h1 className="text-heading-1">
          <PanelEmoji>👋</PanelEmoji>Welcome, {loaderData.displayName}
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
        {loaderData.returning && (
          <p className="mt-2 text-ink">
            {loaderData.firstJoinedYear && `You first joined Lume in ${loaderData.firstJoinedYear}. `}
            Your existing profile information was imported during the onboarding process.
          </p>
        )}
        {loaderData.roles.length > 0 && (
          <p className="mt-2 text-sm text-ink-muted">Roles: {loaderData.roles.join(", ")}</p>
        )}
      </section>

      {loaderData.recentArrivals.length > 0 && <RecentArrivals arrivals={loaderData.recentArrivals} />}

      <div className="grid gap-6 md:grid-cols-2">
        {latestUpdate && (
          <section className="panel p-6">
            <h2 className="text-heading-3"><PanelEmoji>📣</PanelEmoji>Updates</h2>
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
          <h2 className="text-heading-3"><PanelEmoji>📖</PanelEmoji>Directory</h2>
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
          <h2 className="text-heading-3"><PanelEmoji>🗺️</PanelEmoji>Network Map</h2>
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
          <h2 className="text-heading-3"><PanelEmoji>🌱</PanelEmoji>Desire Map</h2>
          <p className="mt-2 text-sm text-ink">
            Post what you wish the network would explore, +1 the wishes you share, and draw arrows
            between related ones. Desires can turn into Salons.
          </p>
          <p className="mt-4">
            <Link to="/desires" draggable={false} className="btn">
              Open Desire Map
            </Link>
          </p>
        </section>

        <section className="panel p-6">
          <h2 className="text-heading-3"><PanelEmoji>💌</PanelEmoji>Invite a peer</h2>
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
          <h2 className="text-heading-3">
            <PanelEmoji>
              👤
              {/* The header's settings gear, so members recognise it there. */}
              <GearIcon className="ml-1.5 inline-block size-[0.85em] align-[-0.1em]" />
            </PanelEmoji>
            Profile &amp; preferences
          </h2>
          <p className="mt-2 text-sm text-ink">
            Update your bio, cropped avatar, Adult-Development Survey answers, organizations, and
            email notification preferences.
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

/** The latest members to arrive, each linked to their profile. Phones show only the first three. */
function RecentArrivals({ arrivals }: { arrivals: RecentArrival[] }) {
  return (
    <section className="panel p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-heading-3"><PanelEmoji>🌞</PanelEmoji>Recent arrivals</h2>
        <Link to="/directory" draggable={false} className="text-sm link">
          See everyone
        </Link>
      </div>
      <ul className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {arrivals.map((member, index) => (
          <li key={member.id} className={index < 3 ? undefined : "max-sm:hidden"}>
            <Link
              to={`/members/${member.id}`}
              draggable={false}
              className="group flex items-start gap-3 rounded-box text-ink no-underline"
            >
              {member.avatarR2Key ? (
                <img
                  src={mediaUrl(member.avatarR2Key)}
                  alt=""
                  className="size-14 shrink-0 rounded-full border border-border-subtle object-cover"
                />
              ) : (
                <span
                  aria-hidden
                  className="grid size-14 shrink-0 place-items-center rounded-full bg-accent/15 text-subhead"
                >
                  {initialsOf(member.displayName)}
                </span>
              )}
              <span className="min-w-0 text-sm">
                <span className="block truncate text-base font-bold group-hover:underline">{member.displayName}</span>
                <span className="block truncate text-ink-muted">
                  {[member.arrived, member.location].filter(Boolean).join(" · ")}
                </span>
                {member.shortBio && <span className="mt-1 line-clamp-2">{member.shortBio}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The emoji before a dashboard panel's title. Screen readers skip it and read only the title. */
function PanelEmoji({ children }: { children: React.ReactNode }) {
  return (
    <span aria-hidden className="mr-2">
      {children}
    </span>
  );
}
