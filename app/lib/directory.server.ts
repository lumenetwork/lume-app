import { type Connection, loadViewerConnections } from "~/lib/connections.server";
import { type ContactLink, readContactLinks } from "~/lib/contact-links";
import type { Db } from "~/lib/db.server";
import { groupBy } from "~/lib/group-by";
import type { MatchMember } from "~/lib/matching";
import { fullName } from "~/lib/names";

export type DirectoryMemberCard = MatchMember & {
  email: string | null;
  timeZone: string | null;
  contactLinks: ContactLink[];
  allowDirectMessages: boolean;
  allTags: string[];
  affiliations: { organizationId: string; name: string; roleTitle: string }[];
};

export type DirectoryOrganizationCard = {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  logoR2Key: string | null;
  description: string;
  members: { id: string; displayName: string; roleTitle: string; avatarR2Key: string | null }[];
};

export type DirectoryData = {
  members: DirectoryMemberCard[];
  organizations: DirectoryOrganizationCard[];
  viewerMember: DirectoryMemberCard | null;
  viewerConnections: Record<string, Connection>;
  incomingConnections: Record<string, Connection>;
  availableTags: string[];
};

type AnswerRow = {
  profileId: string;
  questionKey: string;
  selectedValues: string[];
  otherText: string;
  textValue: string;
};

/** The survey questions whose answers members are matched on. Choices on any other question count only as tags. */
const MATCHED_QUESTIONS = {
  lineages: "theoretical_lineages",
  practices: "practices_modalities",
  skillsOfferings: "skills_offerings",
  areasSeeking: "areas_to_collaborate",
} as const;

const unique = (values: string[]) => [...new Set(values)];

/** What a member's survey answers say about them: their choices by kind, and all together as tags. */
function readAnswers(answers: AnswerRow[]) {
  const choices = (rows: AnswerRow[]) =>
    unique(rows.flatMap((row) => [...row.selectedValues, row.otherText].map((value) => value.trim()).filter(Boolean)));
  const chosenFor = (questionKey: string) => choices(answers.filter((row) => row.questionKey === questionKey));

  const lineages = chosenFor(MATCHED_QUESTIONS.lineages);
  const practices = chosenFor(MATCHED_QUESTIONS.practices);
  const skillsOfferings = chosenFor(MATCHED_QUESTIONS.skillsOfferings);
  const areasSeeking = chosenFor(MATCHED_QUESTIONS.areasSeeking);
  return {
    lineages,
    practices,
    skillsOfferings,
    areasSeeking,
    growingEdge: answers.find((row) => row.questionKey === "growing_edge")?.textValue.trim() ?? "",
    allTags: unique([...lineages, ...practices, ...skillsOfferings, ...areasSeeking, ...choices(answers)]),
  };
}

/**
 * Loads the active members who show in the directory, plus the viewer (`DIR-1`), the organizations
 * they list (`DIR-2`) and the viewer's connections. Never reads `user_archive` or
 * `private_member_addresses`.
 */
export async function loadDirectoryData(sql: Db, viewerId: string): Promise<DirectoryData> {
  const profiles = await sql<
    (Pick<DirectoryMemberCard, "id" | "displayName" | "firstName" | "avatarR2Key" | "shortBio" | "location"> &
      Pick<DirectoryMemberCard, "countryCode" | "timeZone" | "email" | "allowDirectMessages"> & {
        lastName: string;
        contactLinks: unknown;
      })[]
  >`
    select p.id,
           p.first_name as "firstName",
           p.last_name as "lastName",
           p.display_name as "displayName",
           p.avatar_r2_key as "avatarR2Key",
           p.short_bio as "shortBio",
           p.location,
           p.country_code as "countryCode",
           p.time_zone as "timeZone",
           case when p.show_email then p.email end as email,
           p.contact_links as "contactLinks",
           coalesce(mp.allow_direct_messages, true) as "allowDirectMessages"
    from public.profiles p
    left join public.member_preferences mp on mp.profile_id = p.id
    where p.status = 'active'
      and (coalesce(mp.show_in_directory, true) or p.id = ${viewerId})
    order by p.display_name
  `;
  const profileIds = profiles.map((profile) => profile.id);

  const answers = await sql<AnswerRow[]>`
    select pa.profile_id as "profileId",
           q.question_key as "questionKey",
           pa.selected_values as "selectedValues",
           pa.other_text as "otherText",
           pa.text_value as "textValue"
    from public.profile_answers pa
    join public.survey_questions q on q.id = pa.question_id
    where not q.hidden and pa.profile_id = any(${profileIds}::uuid[])
  `;
  const affiliations = await sql<{ profileId: string; organizationId: string; name: string; roleTitle: string }[]>`
    select po.profile_id as "profileId", o.id as "organizationId", o.name, po.role_title as "roleTitle"
    from public.profile_organizations po
    join public.organizations o on o.id = po.organization_id
    where po.profile_id = any(${profileIds}::uuid[])
    order by o.name
  `;
  const organizations = await sql<Omit<DirectoryOrganizationCard, "members">[]>`
    select id, name, slug, website_url as "websiteUrl", logo_r2_key as "logoR2Key", description
    from public.organizations
    order by name
  `;

  const answersByProfile = groupBy(answers, (row) => row.profileId);
  const affiliationsByProfile = groupBy(affiliations, (row) => row.profileId);
  const affiliationsByOrganization = groupBy(affiliations, (row) => row.organizationId);

  const members = profiles.map(({ lastName, contactLinks, ...profile }): DirectoryMemberCard => {
    const listed = affiliationsByProfile.get(profile.id) ?? [];
    return {
      ...profile,
      ...readAnswers(answersByProfile.get(profile.id) ?? []),
      displayName: profile.displayName || fullName({ ...profile, lastName }) || "Member",
      firstName: profile.firstName || profile.displayName.split(/\s+/)[0] || "Member",
      contactLinks: readContactLinks(contactLinks),
      organizationNames: listed.map((row) => row.name),
      affiliations: listed.map(({ profileId, ...affiliation }) => affiliation),
    };
  });
  const memberById = new Map(members.map((member) => [member.id, member]));

  return {
    members,
    organizations: organizations.map((organization) => ({
      ...organization,
      members: (affiliationsByOrganization.get(organization.id) ?? []).map(({ profileId, roleTitle }) => {
        const { id, displayName, avatarR2Key } = memberById.get(profileId)!;
        return { id, displayName, roleTitle, avatarR2Key };
      }),
    })),
    viewerMember: memberById.get(viewerId) ?? null,
    ...(await loadViewerConnections(sql, viewerId)),
    availableTags: unique(members.flatMap((member) => member.allTags)).sort((a, b) => a.localeCompare(b)),
  };
}
