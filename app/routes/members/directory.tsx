import { useMemo, useState } from "react";
import { data, Link, useSearchParams } from "react-router";

import { ConnectionDialog } from "~/components/connection-dialog";
import { countries } from "~/content/countries";
import { servicesContext } from "~/context";
import { parseConnectionMutationForm } from "~/lib/connections";
import {
  deleteMemberConnection,
  loadDirectoryData,
  saveMemberConnection,
  type DirectoryMemberCard,
} from "~/lib/directory.server";
import {
  rankComplementaryCollaborators,
  rankSimilarInquiries,
  rankTopicMatches,
} from "~/lib/matching";
import { mediaUrl } from "~/lib/media";
import { placeTextMatches } from "~/lib/region-aliases";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/directory";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

const COUNTRY_NAME = new Map(countries);

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Member Directory" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const directory = await loadDirectoryData(services.db(), viewerId);
  return { ...directory, viewerId };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const sql = services.db();
  const form = await request.formData();

  const parsed = parseConnectionMutationForm(form);
  if (!parsed.ok) {
    return data({ connectionError: parsed.error }, { status: 400 });
  }

  if (parsed.value.action === "delete") {
    await deleteMemberConnection(sql, viewerId, parsed.value.targetProfileId);
    return { connectionStatus: "Connection removed." };
  }

  const saved = await saveMemberConnection(
    sql,
    viewerId,
    parsed.value.targetProfileId,
    parsed.value.strength,
    parsed.value.reason,
  );
  if (!saved.ok) {
    return data({ connectionError: saved.error }, { status: saved.status });
  }
  return { connectionStatus: "Connection saved." };
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || "?";
}

function memberMatchesQuery(member: DirectoryMemberCard, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (member.displayName.toLowerCase().includes(q)) return true;
  if ((member.shortBio ?? "").toLowerCase().includes(q)) return true;
  if (member.growingEdge.toLowerCase().includes(q)) return true;
  if (member.allTags.some((t) => t.toLowerCase().includes(q))) return true;
  if (member.organizationNames.some((org) => org.toLowerCase().includes(q))) return true;
  const countryLabel = member.countryCode ? (COUNTRY_NAME.get(member.countryCode) ?? "") : "";
  return placeTextMatches(`${member.location ?? ""} ${countryLabel}`, rawQuery);
}

export default function MemberDirectory({ loaderData, actionData }: Route.ComponentProps) {
  const {
    members,
    organizations,
    viewerMember,
    viewerConnections,
    availableTags,
    viewerId,
  } = loaderData;

  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState("");
  const [viewMode, setViewMode] = useState<"members" | "organizations">("members");
  const [matchMode, setMatchMode] = useState<"similar" | "collaborators">("similar");
  const [editingConnId, setEditingConnId] = useState<string | null>(null);

  const selectedId = searchParams.get("selected");
  const selectedMember = useMemo(
    () => members.find((m) => m.id === selectedId) ?? null,
    [members, selectedId],
  );

  const filteredMembers = useMemo(
    () =>
      members.filter((m) => {
        if (selectedTag && !m.allTags.includes(selectedTag)) return false;
        return memberMatchesQuery(m, query);
      }),
    [members, query, selectedTag],
  );

  const filteredOrgs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return organizations;
    return organizations.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.description.toLowerCase().includes(q) ||
        o.members.some((m) => m.displayName.toLowerCase().includes(q)),
    );
  }, [organizations, query]);

  const similarMatches = useMemo(
    () => rankSimilarInquiries(members, viewerMember, 4),
    [members, viewerMember],
  );
  const collaboratorMatches = useMemo(
    () => rankComplementaryCollaborators(members, viewerMember, 4),
    [members, viewerMember],
  );
  const topicMatches = useMemo(
    () => (query.trim().length >= 3 ? rankTopicMatches(members, query, viewerId).slice(0, 4) : []),
    [members, query, viewerId],
  );

  const activeRecommendations =
    topicMatches.length > 0
      ? topicMatches
      : matchMode === "similar"
        ? similarMatches
        : collaboratorMatches;

  const connectionStatus =
    actionData && "connectionStatus" in actionData ? actionData.connectionStatus : null;
  const connectionError =
    actionData && "connectionError" in actionData ? actionData.connectionError : null;

  function openMember(id: string | null) {
    setEditingConnId(null);
    const next = new URLSearchParams(searchParams);
    if (id) next.set("selected", id);
    else next.delete("selected");
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-heading-1 font-medium text-brand-dark">Member Directory</h1>
          <p className="mt-1 text-sm text-muted">
            {members.length} active {members.length === 1 ? "member" : "members"} ·{" "}
            {organizations.length} affiliated{" "}
            {organizations.length === 1 ? "organization" : "organizations"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode("members")}
            className={`cursor-pointer rounded px-3 py-1.5 text-sm font-medium ${
              viewMode === "members"
                ? "bg-brand text-white"
                : "border border-[#ccc] bg-white text-ink hover:border-brand"
            }`}
          >
            Members ({filteredMembers.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("organizations")}
            className={`cursor-pointer rounded px-3 py-1.5 text-sm font-medium ${
              viewMode === "organizations"
                ? "bg-brand text-white"
                : "border border-[#ccc] bg-white text-ink hover:border-brand"
            }`}
          >
            Organizations ({filteredOrgs.length})
          </button>
          <Link
            to="/network"
            className="rounded border border-brand px-3 py-1.5 text-sm font-medium text-brand no-underline hover:bg-brand hover:text-white"
          >
            Open Network Map
          </Link>
        </div>
      </div>

      {connectionStatus && (
        <p role="status" className="rounded bg-[#f2f8f1] px-4 py-2 text-sm text-brand-dark">
          {connectionStatus}
        </p>
      )}
      {connectionError && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-800">
          {connectionError}
        </p>
      )}

      <div className="grid gap-3 rounded-md border border-[#e3e3e3] bg-white p-4 md:grid-cols-[1fr_260px]">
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

      {activeRecommendations.length > 0 && viewMode === "members" && (
        <section className="rounded-md border border-[#d6e4dc] bg-[#f7faf8] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-heading-3 font-medium text-brand-dark">
              {topicMatches.length > 0
                ? `Matches for “${query.trim()}”`
                : "Peers exploring similar inquiries & potential collaborators"}
            </h2>
            {topicMatches.length === 0 && (
              <div className="flex gap-2 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setMatchMode("similar")}
                  className={`cursor-pointer rounded px-2.5 py-1 ${
                    matchMode === "similar"
                      ? "bg-brand text-white"
                      : "border border-[#ccc] bg-white text-ink"
                  }`}
                >
                  Similar inquiries
                </button>
                <button
                  type="button"
                  onClick={() => setMatchMode("collaborators")}
                  className={`cursor-pointer rounded px-2.5 py-1 ${
                    matchMode === "collaborators"
                      ? "bg-brand text-white"
                      : "border border-[#ccc] bg-white text-ink"
                  }`}
                >
                  Collaborators
                </button>
              </div>
            )}
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {activeRecommendations.map(({ member, reasons }) => (
              <button
                key={member.id}
                type="button"
                onClick={() => openMember(member.id)}
                className="cursor-pointer rounded border border-[#dce3de] bg-white p-3 text-left transition hover:border-brand"
              >
                <p className="font-bold text-brand-dark">{member.displayName}</p>
                {member.location && <p className="text-xs text-muted">{member.location}</p>}
                {reasons[0] && <p className="mt-1.5 text-xs text-brand">{reasons[0]}</p>}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className={selectedMember ? "grid gap-6 lg:grid-cols-[1fr_360px]" : ""}>
        <div>
          {viewMode === "members" ? (
            filteredMembers.length === 0 ? (
              <p className="rounded-md border border-[#e3e3e3] bg-white p-6 text-sm text-muted">
                No active members match that filter.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredMembers.map((member) => {
                  const conn = viewerConnections[member.id];
                  return (
                    <article
                      key={member.id}
                      className={`flex flex-col justify-between rounded-md border bg-white p-5 transition ${
                        selectedId === member.id
                          ? "border-brand ring-1 ring-brand"
                          : "border-[#e3e3e3]"
                      }`}
                    >
                      <div>
                        <div className="flex items-start gap-3">
                          {member.avatarR2Key ? (
                            <img
                              src={mediaUrl(member.avatarR2Key)}
                              alt={member.displayName}
                              className="h-12 w-12 shrink-0 rounded-full border border-[#e3e3e3] object-cover"
                            />
                          ) : (
                            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand/15 text-sm font-bold text-brand-dark">
                              {initialsOf(member.displayName)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h2 className="truncate font-bold text-brand-dark">
                              {member.displayName}
                            </h2>
                            {member.location && (
                              <p className="truncate text-xs text-muted">{member.location}</p>
                            )}
                          </div>
                        </div>

                        {member.shortBio && (
                          <p className="mt-3 line-clamp-3 text-sm text-ink">{member.shortBio}</p>
                        )}

                        {member.allTags.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {member.allTags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full bg-[#f2f6f3] px-2.5 py-0.5 text-[11px] font-medium text-brand-dark"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#f0f0f0] pt-3 text-xs">
                        <button
                          type="button"
                          onClick={() => openMember(member.id)}
                          className="cursor-pointer font-bold text-brand hover:underline"
                        >
                          Quick view &amp; connect
                        </button>
                        {conn ? (
                          <span className="rounded bg-brand/10 px-2 py-0.5 text-brand-dark">
                            Connected ({conn.strength}/4)
                          </span>
                        ) : (
                          <Link
                            to={`/members/${member.id}`}
                            className="text-muted no-underline hover:text-brand"
                          >
                            Full profile →
                          </Link>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : filteredOrgs.length === 0 ? (
            <p className="rounded-md border border-[#e3e3e3] bg-white p-6 text-sm text-muted">
              No affiliated organizations match your search yet.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredOrgs.map((org) => (
                <article key={org.id} className="rounded-md border border-[#e3e3e3] bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-heading-3 font-medium text-brand-dark">{org.name}</h2>
                      {org.websiteUrl && (
                        <a
                          href={org.websiteUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="text-xs text-brand hover:underline"
                        >
                          {org.websiteUrl}
                        </a>
                      )}
                    </div>
                    {org.logoR2Key && (
                      <img
                        src={mediaUrl(org.logoR2Key)}
                        alt={org.name}
                        className="h-10 w-10 rounded border border-[#eee] object-cover"
                      />
                    )}
                  </div>
                  {org.description && <p className="mt-2 text-sm text-ink">{org.description}</p>}
                  {org.members.length > 0 && (
                    <div className="mt-3 border-t border-[#f0f0f0] pt-3">
                      <p className="text-xs font-bold text-muted">Affiliated Lume members</p>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {org.members.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => openMember(m.id)}
                            className="cursor-pointer rounded-full border border-[#dce3de] bg-[#f9faf8] px-2.5 py-0.5 text-xs text-brand-dark hover:border-brand"
                          >
                            {m.displayName}
                            {m.roleTitle ? ` · ${m.roleTitle}` : ""}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>

        {selectedMember && (
          <aside
            aria-label="Member details"
            className="h-fit space-y-4 rounded-md border border-[#e3e3e3] bg-white p-5 lg:sticky lg:top-6"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-brand-dark">{selectedMember.displayName}</h2>
                {selectedMember.location && (
                  <p className="text-xs text-muted">{selectedMember.location}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => openMember(null)}
                className="cursor-pointer text-xs text-muted underline hover:text-ink"
              >
                Close
              </button>
            </div>

            {selectedMember.shortBio && <p className="text-sm text-ink">{selectedMember.shortBio}</p>}
            {selectedMember.growingEdge && (
              <div>
                <p className="text-xs font-bold text-muted">Current growing edge</p>
                <p className="mt-1 text-sm text-ink">{selectedMember.growingEdge}</p>
              </div>
            )}

            {selectedMember.affiliations.length > 0 && (
              <div>
                <p className="text-xs font-bold text-muted">Organizations</p>
                <ul className="mt-1 space-y-1 text-sm text-ink">
                  {selectedMember.affiliations.map((aff) => (
                    <li key={aff.organizationId}>
                      <strong>{aff.name}</strong>
                      {aff.roleTitle ? ` — ${aff.roleTitle}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(selectedMember.email || selectedMember.contactLinks.length > 0) && (
              <div className="space-y-1">
                <p className="text-xs font-bold text-muted">How to reach me</p>
                {selectedMember.email && (
                  <p className="text-sm">
                    <a href={`mailto:${selectedMember.email}`} className="text-brand hover:underline">
                      {selectedMember.email}
                    </a>
                  </p>
                )}
                {selectedMember.contactLinks.map((link, idx) => (
                  <p key={idx} className="text-sm">
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-brand hover:underline"
                    >
                      {link.label}
                    </a>
                  </p>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-[#eee] pt-4">
              <Link to={`/members/${selectedMember.id}`} className="btn no-underline">
                View full profile
              </Link>
              {selectedMember.id !== viewerId && (
                <button
                  type="button"
                  onClick={() =>
                    setEditingConnId((cur) =>
                      cur === selectedMember.id ? null : selectedMember.id,
                    )
                  }
                  className="cursor-pointer rounded border border-brand px-3 py-2 text-sm font-medium text-brand hover:bg-brand hover:text-white"
                >
                  {viewerConnections[selectedMember.id] ? "Update connection" : "Log connection"}
                </button>
              )}
            </div>

            {selectedMember.id !== viewerId && (
              <p className="text-xs text-muted">
                {selectedMember.allowDirectMessages
                  ? "Direct messages open once 1:1 messaging launches in Phase 2."
                  : "This member prefers not to receive unsolicited direct messages."}
              </p>
            )}

            {editingConnId === selectedMember.id && selectedMember.id !== viewerId && (
              <ConnectionDialog
                targetProfileId={selectedMember.id}
                targetName={selectedMember.displayName}
                existing={viewerConnections[selectedMember.id] ?? null}
                onClose={() => setEditingConnId(null)}
              />
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
