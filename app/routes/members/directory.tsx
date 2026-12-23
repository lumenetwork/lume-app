import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { MemberCard, MemberPanel, OrganizationCard } from "~/components/directory-cards";
import { FormError, StatusMessage } from "~/components/messages";
import { connectionFormAction } from "~/lib/connection-form.server";
import { memberMatches, organizationMatches } from "~/lib/directory-search";
import { loadDirectoryData } from "~/lib/directory.server";
import {
  rankComplementaryCollaborators,
  rankSimilarInquiries,
  rankTopicMatches,
} from "~/lib/matching";
import { pick } from "~/lib/pick";
import { unlessOnlyQueryChanged } from "~/lib/revalidation";
import { requireOnboardedMember, signedIn } from "~/middleware/guards.server";
import type { Route } from "./+types/directory";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Member Directory" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const { sql, viewerId } = signedIn(context);
  const directory = await loadDirectoryData(sql, viewerId);
  return { ...directory, viewerId };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { sql, viewerId } = signedIn(context);
  return connectionFormAction(request, sql, viewerId, "Connection saved.");
}

// Whose panel is open is in the query string.
export const shouldRevalidate = unlessOnlyQueryChanged;

/** One of a few choices, filled in when it's the one in use. */
function ToggleButton({ on, className, ...button }: { on: boolean; className: string } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`cursor-pointer font-medium ${on ? "bg-accent text-white" : "border border-border-control bg-surface text-ink"} ${className}`}
      {...button}
    />
  );
}

export default function MemberDirectory({ loaderData, actionData }: Route.ComponentProps) {
  const { members, organizations, viewerMember, viewerConnections, availableTags, viewerId } = loaderData;

  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState("");
  const [viewMode, setViewMode] = useState<"members" | "organizations">("members");
  const [matchMode, setMatchMode] = useState<"similar" | "collaborators">("similar");

  const selectedId = searchParams.get("selected");
  const selectedMember = members.find((member) => member.id === selectedId);

  const foundMembers = useMemo(
    () => members.filter((m) => (!selectedTag || m.allTags.includes(selectedTag)) && memberMatches(m, query)),
    [members, query, selectedTag],
  );
  const foundOrganizations = useMemo(
    () => organizations.filter((organization) => organizationMatches(organization, query)),
    [organizations, query],
  );

  const topicMatches = useMemo(
    () => (query.trim().length >= 3 ? rankTopicMatches(members, query, viewerId).slice(0, 4) : []),
    [members, query, viewerId],
  );
  const peerMatches = useMemo(() => {
    const rankPeers = matchMode === "similar" ? rankSimilarInquiries : rankComplementaryCollaborators;
    return rankPeers(members, viewerMember, 4);
  }, [members, viewerMember, matchMode]);
  const recommendations = topicMatches.length > 0 ? topicMatches : peerMatches;

  function openMember(id: string | null) {
    const next = new URLSearchParams(searchParams);
    if (id) next.set("selected", id);
    else next.delete("selected");
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-heading-1">Member Directory</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {members.length} active {members.length === 1 ? "member" : "members"} ·{" "}
            {organizations.length} affiliated{" "}
            {organizations.length === 1 ? "organization" : "organizations"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ToggleButton on={viewMode === "members"} onClick={() => setViewMode("members")} className="px-3 py-1.5 text-sm hover:border-accent">
            Members ({foundMembers.length})
          </ToggleButton>
          <ToggleButton
            on={viewMode === "organizations"}
            onClick={() => setViewMode("organizations")}
            className="px-3 py-1.5 text-sm hover:border-accent"
          >
            Organizations ({foundOrganizations.length})
          </ToggleButton>
          <Link
            to="/network"
            className="border border-accent px-3 py-1.5 text-sm font-medium text-accent no-underline hover:bg-accent hover:text-white"
          >
            Open Network Map
          </Link>
        </div>
      </div>

      <StatusMessage className="bg-info px-4 py-2 text-sm text-ink">{pick(actionData, "connectionStatus")}</StatusMessage>
      <FormError>{pick(actionData, "connectionError")}</FormError>

      <div className="grid gap-3 panel p-4 md:grid-cols-[1fr_260px]">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, city/region (e.g., Bay Area, DACH), lineages, practices, or org…"
          aria-label="Search directory"
          className="field"
        />
        <select
          value={selectedTag}
          onChange={(e) => setSelectedTag(e.target.value)}
          aria-label="Filter by lineage or practice tag"
          className="field py-1.5 text-sm"
        >
          <option value="">All practices &amp; lineages</option>
          {availableTags.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
      </div>

      {recommendations.length > 0 && viewMode === "members" && (
        <section className="border border-border-subtle panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-heading-3">
              {topicMatches.length > 0
                ? `Matches for “${query.trim()}”`
                : "Peers exploring similar inquiries & potential collaborators"}
            </h2>
            {topicMatches.length === 0 && (
              <div className="flex gap-2">
                <ToggleButton on={matchMode === "similar"} onClick={() => setMatchMode("similar")} className="px-2.5 py-1 text-xs">
                  Similar inquiries
                </ToggleButton>
                <ToggleButton
                  on={matchMode === "collaborators"}
                  onClick={() => setMatchMode("collaborators")}
                  className="px-2.5 py-1 text-xs"
                >
                  Collaborators
                </ToggleButton>
              </div>
            )}
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recommendations.map(({ member, reasons }) => (
              <button
                key={member.id}
                type="button"
                onClick={() => openMember(member.id)}
                className="cursor-pointer border border-border-subtle bg-surface p-3 text-left transition hover:border-accent"
              >
                <p className="font-bold text-ink">{member.displayName}</p>
                {member.location && <p className="text-xs text-ink-muted">{member.location}</p>}
                {reasons[0] && <p className="mt-1.5 text-xs text-accent">{reasons[0]}</p>}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className={selectedMember ? "grid gap-6 lg:grid-cols-[1fr_360px]" : ""}>
        {viewMode === "members" ? (
          <Results empty="No active members match that filter." className="sm:grid-cols-2 lg:grid-cols-3">
            {foundMembers.map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                connection={viewerConnections[member.id]}
                selected={member.id === selectedId}
                onOpen={() => openMember(member.id)}
              />
            ))}
          </Results>
        ) : (
          <Results empty="No affiliated organizations match your search yet." className="md:grid-cols-2">
            {foundOrganizations.map((organization) => (
              <OrganizationCard key={organization.id} organization={organization} onOpenMember={openMember} />
            ))}
          </Results>
        )}

        {selectedMember && (
          <MemberPanel
            member={selectedMember}
            isSelf={selectedMember.id === viewerId}
            connection={viewerConnections[selectedMember.id]}
            onClose={() => openMember(null)}
          />
        )}
      </div>
    </div>
  );
}

/** A grid of what a search found, or `empty` when it found nothing. */
function Results({ empty, className, children }: { empty: string; className: string; children: React.ReactNode[] }) {
  return (
    <div>
      {children.length === 0 ? (
        <p className="panel p-6 text-sm text-ink-muted">{empty}</p>
      ) : (
        <div className={`grid gap-4 ${className}`}>{children}</div>
      )}
    </div>
  );
}
