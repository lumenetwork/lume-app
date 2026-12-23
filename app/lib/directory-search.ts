import type { DirectoryMemberCard, DirectoryOrganizationCard } from "~/lib/directory.server";
import { matchesPlace } from "~/lib/region-aliases";

const includesText = (texts: (string | null)[], query: string) =>
  texts.some((text) => text?.toLowerCase().includes(query.trim().toLowerCase()));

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
