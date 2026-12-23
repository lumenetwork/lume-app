/** How the Directory shows a member, a member in detail, and an organization. */
import { Link } from "react-router";

import { Avatar } from "~/components/avatar";
import { ConnectionControls } from "~/components/connection-controls";
import { ExternalLink } from "~/components/external-link";
import { TagChips } from "~/components/tag-chips";
import type { Connection } from "~/lib/connections.server";
import type { DirectoryMemberCard, DirectoryOrganizationCard } from "~/lib/directory.server";
import { initialsOf } from "~/lib/initials";
import { mediaUrl } from "~/lib/media";

export function MemberCard({
  member,
  connection,
  selected,
  onOpen,
}: {
  member: DirectoryMemberCard;
  connection: Connection | undefined;
  selected: boolean;
  onOpen: () => void;
}) {
  return (
    <article
      className={`flex flex-col justify-between border bg-surface p-5 transition ${
        selected ? "border-accent ring-1 ring-accent" : "border-border-subtle"
      }`}
    >
      <div>
        <div className="flex items-start gap-3">
          <Avatar
            photoKey={member.avatarR2Key}
            initials={initialsOf(member.displayName)}
            alt={member.displayName}
            className="size-12 text-subhead"
          />
          <div className="min-w-0">
            <h2 className="truncate font-bold text-ink">{member.displayName}</h2>
            {member.location && <p className="truncate text-xs text-ink-muted">{member.location}</p>}
          </div>
        </div>
        {member.shortBio && <p className="mt-3 line-clamp-3 text-sm text-ink">{member.shortBio}</p>}
        <TagChips tags={member.allTags} max={3} className="mt-3" />
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border-subtle pt-3 text-xs">
        <button type="button" onClick={onOpen} className="cursor-pointer font-bold link">
          Quick view &amp; connect
        </button>
        {connection ? (
          <span className="bg-accent/10 px-2 py-0.5 text-ink">Connected ({connection.strength}/4)</span>
        ) : (
          <Link to={`/members/${member.id}`} className="text-ink-muted no-underline hover:text-accent">
            Full profile →
          </Link>
        )}
      </div>
    </article>
  );
}

function Detail({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-sm font-bold text-ink">{title}</p>
      <div className="mt-1 space-y-1 text-sm text-ink">{children}</div>
    </div>
  );
}

/** The panel beside the list, with more about the member picked from it. */
export function MemberPanel({
  member,
  isSelf,
  connection,
  onClose,
}: {
  member: DirectoryMemberCard;
  isSelf: boolean;
  connection: Connection | undefined;
  onClose: () => void;
}) {
  return (
    <aside aria-label="Member details" className="h-fit space-y-4 panel p-5 lg:sticky lg:top-6">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-ink">{member.displayName}</h2>
          {member.location && <p className="text-xs text-ink-muted">{member.location}</p>}
        </div>
        <button type="button" onClick={onClose} className="cursor-pointer text-xs text-ink-muted underline hover:text-ink">
          Close
        </button>
      </div>

      {member.shortBio && <p className="text-sm text-ink">{member.shortBio}</p>}
      {member.growingEdge && <Detail title="Current growing edge">{member.growingEdge}</Detail>}
      {member.affiliations.length > 0 && (
        <Detail title="Organizations">
          <ul className="space-y-1">
            {member.affiliations.map((affiliation) => (
              <li key={affiliation.organizationId}>
                <strong>{affiliation.name}</strong>
                {affiliation.roleTitle ? ` — ${affiliation.roleTitle}` : ""}
              </li>
            ))}
          </ul>
        </Detail>
      )}
      {(member.email || member.contactLinks.length > 0) && (
        <Detail title="How to reach me">
          {member.email && (
            <p>
              <a href={`mailto:${member.email}`} className="link">
                {member.email}
              </a>
            </p>
          )}
          {member.contactLinks.map((link, index) => (
            <p key={index}>
              <ExternalLink href={link.url} className="link">
                {link.label}
              </ExternalLink>
            </p>
          ))}
        </Detail>
      )}

      <ConnectionControls
        key={member.id}
        member={member}
        isSelf={isSelf}
        connection={connection ?? null}
        className="border-t border-border-subtle pt-4"
      >
        {!isSelf && (
          <p className="text-xs text-ink-muted">
            {member.allowDirectMessages
              ? "Direct messages open once 1:1 messaging launches in Phase 2."
              : "This member prefers not to receive unsolicited direct messages."}
          </p>
        )}
      </ConnectionControls>
    </aside>
  );
}

export function OrganizationCard({
  organization,
  onOpenMember,
}: {
  organization: DirectoryOrganizationCard;
  onOpenMember: (memberId: string) => void;
}) {
  return (
    <article className="panel p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-heading-3">{organization.name}</h2>
          {organization.websiteUrl && (
            <ExternalLink href={organization.websiteUrl} className="text-xs link">
              {organization.websiteUrl}
            </ExternalLink>
          )}
        </div>
        {organization.logoR2Key && (
          <img
            src={mediaUrl(organization.logoR2Key)}
            alt={organization.name}
            className="h-10 w-10 border border-border-subtle object-cover"
          />
        )}
      </div>
      {organization.description && <p className="mt-2 text-sm text-ink">{organization.description}</p>}
      {organization.members.length > 0 && (
        <div className="mt-3 border-t border-border-subtle pt-3">
          <p className="text-sm font-bold text-ink">Affiliated Lume members</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {organization.members.map((member) => (
              <button
                key={member.id}
                type="button"
                onClick={() => onOpenMember(member.id)}
                className="cursor-pointer rounded-full border border-border-subtle bg-surface-alt px-2.5 py-0.5 text-xs text-ink hover:border-accent"
              >
                {member.displayName}
                {member.roleTitle ? ` · ${member.roleTitle}` : ""}
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
