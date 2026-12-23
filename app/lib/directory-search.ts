import type { DirectoryMemberCard, DirectoryOrganizationCard } from "~/lib/directory.server";
import { foldAccents } from "~/lib/fold-text";
import { matchesPlace } from "~/lib/region-aliases";

function includesText(texts: (string | null)[], query: string) {
  const q = foldAccents(query.trim());
  return texts.some((text) => text !== null && foldAccents(text).includes(q));
}

/** Whether a search finds a member: by name, bio, growing edge, tags, organizations or where they are. */
export function memberMatches(member: DirectoryMemberCard, query: string): boolean {
  const texts = [member.displayName, member.shortBio, member.growingEdge, ...member.allTags, ...member.organizationNames];
  return includesText(texts, query) || matchesPlace(member, query);
}

/** Whether a search finds an organization: by its name, description or members. */
export function organizationMatches(organization: DirectoryOrganizationCard, query: string): boolean {
  const names = organization.members.map((member) => member.displayName);
  return includesText([organization.name, organization.description, ...names], query);
}
