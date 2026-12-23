import { type ContactLink, readContactLinks } from "~/lib/contact-links";
import type { Db } from "~/lib/db.server";
import { usableImageKey } from "~/lib/media.server";
import { fullName } from "~/lib/names";
import type { OrgOption } from "~/lib/organizations";
import { type Affiliation, listAffiliations, listOrganizations, replaceAffiliations } from "~/lib/organizations.server";
import type { ParsedProfileEdit, PrivateAddressInput } from "~/lib/profile-form";
import type { SurveyAnswerValue, SurveyQuestionItem, SurveyQuestionKind } from "~/lib/survey";
import {
  getProfileSurveyAnswers,
  listSurveyQuestions,
  saveProfileSurveyAnswers,
} from "~/lib/survey.server";
import { isUuid } from "~/lib/uuid";

export type MemberProfileSurveySection = {
  questionId: string;
  questionKey: string;
  kind: SurveyQuestionKind;
  label: string;
  selectedValues: string[];
  otherText: string;
  textValue: string;
};

export type MemberProfileActivityItem = {
  id: string;
  kind: "forum_post" | "resource";
  title: string;
  excerpt: string;
  occurredAt: Date;
};

export type MemberProfileView = {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string;
  avatarR2Key: string | null;
  shortBio: string | null;
  introduction: string | null;
  location: string | null;
  countryCode: string | null;
  timeZone: string | null;
  /** Sign-in email, strictly null unless the member enabled `show_email`. */
  email: string | null;
  contactLinks: ContactLink[];
  showActivity: boolean;
  allowDirectMessages: boolean;
  affiliations: Affiliation[];
  surveySections: MemberProfileSurveySection[];
  activityItems: MemberProfileActivityItem[];
};

/**
 * A member's latest posts and resources from the old site, newest first. Leaves out imported posts
 * with no date, which can't be placed among them.
 */
async function loadRecentActivity(sql: Db, profileId: string): Promise<MemberProfileActivityItem[]> {
  return sql<MemberProfileActivityItem[]>`
    (
      select p.id, 'forum_post' as kind, t.title, left(p.body_markdown, 200) as excerpt,
             p.legacy_created_at as "occurredAt"
      from public.legacy_forum_posts p
      join public.legacy_forum_threads t on t.id = p.thread_id
      where p.author_profile_id = ${profileId} and p.legacy_created_at is not null
      order by p.legacy_created_at desc
      limit 5
    )
    union all
    (
      select r.id, 'resource', r.title, left(r.summary, 200), coalesce(r.legacy_published_at, r.created_at)
      from public.legacy_resources r
      where r.author_profile_id = ${profileId}
      order by coalesce(r.legacy_published_at, r.created_at) desc
      limit 5
    )
    order by "occurredAt" desc
    limit 8
  `;
}

/**
 * Loads one active member's public-to-members profile view.
 * Physically excludes `private_member_addresses` and masks `email` unless `show_email = true`.
 */
export async function getMemberProfileView(
  sql: Db,
  profileId: string,
): Promise<MemberProfileView | null> {
  if (!isUuid(profileId)) return null;

  const [row] = await sql<(Omit<MemberProfileView, "contactLinks" | "affiliations" | "surveySections" | "activityItems"> & {
    contactLinks: unknown;
  })[]>`
    select p.id,
           p.first_name as "firstName",
           p.last_name as "lastName",
           p.display_name as "displayName",
           p.avatar_r2_key as "avatarR2Key",
           p.short_bio as "shortBio",
           p.introduction,
           p.location,
           p.country_code as "countryCode",
           p.time_zone as "timeZone",
           case when p.show_email then p.email else null end as email,
           p.contact_links as "contactLinks",
           coalesce(mp.show_activity, true) as "showActivity",
           coalesce(mp.allow_direct_messages, true) as "allowDirectMessages"
    from public.profiles p
    left join public.member_preferences mp on mp.profile_id = p.id
    where p.id = ${profileId}
      and p.status = 'active'
  `;
  if (!row) return null;

  const affiliations = await listAffiliations(sql, profileId);

  const surveySections = await sql<MemberProfileSurveySection[]>`
    select q.id as "questionId",
           q.question_key as "questionKey",
           q.kind,
           q.label,
           pa.selected_values as "selectedValues",
           btrim(pa.other_text) as "otherText",
           btrim(pa.text_value) as "textValue"
    from public.survey_questions q
    join public.profile_answers pa
      on pa.question_id = q.id and pa.profile_id = ${profileId}
    where not q.hidden
      and (cardinality(pa.selected_values) > 0 or btrim(pa.other_text || pa.text_value) <> '')
    order by q.sort_order asc, q.created_at asc
  `;

  const activityItems = row.showActivity ? await loadRecentActivity(sql, profileId) : [];

  return {
    ...row,
    displayName: row.displayName || fullName(row) || "Member",
    contactLinks: readContactLinks(row.contactLinks),
    affiliations,
    surveySections,
    activityItems,
  };
}

export type OwnProfileEditorData = {
  profile: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatarR2Key: string | null;
    shortBio: string;
    introduction: string;
    location: string;
    countryCode: string;
    timeZone: string;
    showEmail: boolean;
    contactLinks: ContactLink[];
  };
  privateAddress: PrivateAddressInput;
  affiliations: Affiliation[];
  organizations: OrgOption[];
  questions: SurveyQuestionItem[];
  answers: Record<string, SurveyAnswerValue>;
};

export async function getOwnProfileEditorData(
  sql: Db,
  userId: string,
  options: { includeHiddenSurvey?: boolean } = {},
): Promise<OwnProfileEditorData | null> {
  const [profile] = await sql<(Omit<OwnProfileEditorData["profile"], "contactLinks"> & { contactLinks: unknown })[]>`
    select id,
           email,
           first_name as "firstName",
           last_name as "lastName",
           avatar_r2_key as "avatarR2Key",
           coalesce(short_bio, '') as "shortBio",
           coalesce(introduction, '') as introduction,
           coalesce(location, '') as location,
           coalesce(country_code, 'US') as "countryCode",
           coalesce(time_zone, '') as "timeZone",
           show_email as "showEmail",
           contact_links as "contactLinks"
    from public.profiles
    where id = ${userId}
  `;
  if (!profile) return null;

  const [addr] = await sql<PrivateAddressInput[]>`
    select address_line1 as "addressLine1",
           address_line2 as "addressLine2",
           city,
           state_region as "stateRegion",
           postal_code as "postalCode",
           country_code as "countryCode"
    from public.private_member_addresses
    where profile_id = ${userId}
  `;

  const affiliations = await listAffiliations(sql, userId);

  const organizations = await listOrganizations(sql);

  const [questions, answers] = await Promise.all([
    listSurveyQuestions(sql, { includeHidden: options.includeHiddenSurvey }),
    getProfileSurveyAnswers(sql, userId),
  ]);

  return {
    profile: { ...profile, contactLinks: readContactLinks(profile.contactLinks) },
    // An empty address saved before the country could be blank still holds a country; show none.
    privateAddress:
      addr && (addr.addressLine1 || addr.city)
        ? addr
        : { addressLine1: "", addressLine2: "", city: "", stateRegion: "", postalCode: "", countryCode: "" },
    affiliations,
    organizations,
    questions,
    answers,
  };
}

export async function saveOwnProfileEditorData(
  sql: Db,
  userId: string,
  profileInput: ParsedProfileEdit,
  questions: SurveyQuestionItem[],
  answers: Record<string, SurveyAnswerValue>,
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`
      update public.profiles
      set first_name = ${profileInput.firstName},
          last_name = ${profileInput.lastName},
          display_name = ${fullName(profileInput)},
          location = ${profileInput.location},
          country_code = ${profileInput.countryCode},
          time_zone = ${profileInput.timeZone},
          short_bio = ${profileInput.shortBio},
          introduction = ${profileInput.introduction},
          avatar_r2_key = ${await usableImageKey(tx, userId, profileInput.avatarR2Key)},
          show_email = ${profileInput.showEmail},
          -- tx.json encodes the array once; a JSON.stringify'd string would be encoded again, as a
          -- JSON string, which the column's array check rejects.
          contact_links = ${tx.json(profileInput.contactLinks)},
          profile_completed_at = coalesce(profile_completed_at, now()),
          updated_at = now()
      where id = ${userId}
    `;

    await replaceAffiliations(tx, userId, profileInput.affiliations);
    await saveProfileSurveyAnswers(tx, userId, questions, answers);
  });
}

export async function saveOwnPrivateAddress(
  sql: Db,
  userId: string,
  address: PrivateAddressInput,
): Promise<void> {
  await sql`
    insert into public.private_member_addresses (
      profile_id, address_line1, address_line2, city, state_region, postal_code, country_code, updated_at
    )
    values (
      ${userId}, ${address.addressLine1}, ${address.addressLine2}, ${address.city},
      ${address.stateRegion}, ${address.postalCode}, ${address.countryCode}, now()
    )
    on conflict (profile_id) do update
    set address_line1 = excluded.address_line1,
        address_line2 = excluded.address_line2,
        city = excluded.city,
        state_region = excluded.state_region,
        postal_code = excluded.postal_code,
        country_code = excluded.country_code,
        updated_at = now()
  `;
}
