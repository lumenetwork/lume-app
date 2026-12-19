import type { Db } from "~/lib/db.server";
import { isSafePublicHttpUrl } from "~/lib/legacy-import";
import { IMAGE_KEY } from "~/lib/media";
import {
  slugifyOrganizationName,
  type ContactLink,
  type OrgOption,
  type ParsedProfileEdit,
  type PrivateAddressInput,
  type SurveyAnswerValue,
  type SurveyQuestionItem,
  type SurveyQuestionKind,
} from "~/lib/survey";
import {
  getProfileSurveyAnswers,
  listSurveyQuestions,
  saveProfileSurveyAnswers,
} from "~/lib/survey.server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MemberProfileSurveySection = {
  questionId: string;
  questionKey: string;
  kind: SurveyQuestionKind;
  label: string;
  selectedValues: string[];
  otherText: string;
  textValue: string;
};

export type MemberProfileAffiliation = {
  organizationId: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  logoR2Key: string | null;
  roleTitle: string;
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
  affiliations: MemberProfileAffiliation[];
  surveySections: MemberProfileSurveySection[];
  activityItems: MemberProfileActivityItem[];
};

function parseContactLinksJson(raw: unknown): ContactLink[] {
  if (!Array.isArray(raw)) return [];
  const out: ContactLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const url = isSafePublicHttpUrl(obj.url);
    if (!url) continue;
    const rawKind = String(obj.kind ?? "other");
    const kind: ContactLink["kind"] =
      rawKind === "website" || rawKind === "linkedin" || rawKind === "mastodon" ? rawKind : "other";
    const label = String(obj.label ?? "").trim().slice(0, 60) || "Link";
    out.push({ kind, label, url });
  }
  return out;
}

/**
 * Loads one active member's public-to-members profile view.
 * Physically excludes `private_member_addresses` and masks `email` unless `show_email = true`.
 */
export async function getMemberProfileView(
  sql: Db,
  profileId: string,
): Promise<MemberProfileView | null> {
  if (!UUID_RE.test(profileId)) return null;

  const [row] = await sql<{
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
    email: string | null;
    contactLinks: unknown;
    showActivity: boolean;
    allowDirectMessages: boolean;
  }[]>`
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
    limit 1
  `;
  if (!row) return null;

  const affiliations = await sql<MemberProfileAffiliation[]>`
    select o.id as "organizationId",
           o.name,
           o.slug,
           o.website_url as "websiteUrl",
           o.logo_r2_key as "logoR2Key",
           po.role_title as "roleTitle"
    from public.profile_organizations po
    join public.organizations o on o.id = po.organization_id
    where po.profile_id = ${profileId}
    order by po.sort_order asc, o.name asc
  `;

  const answerRows = await sql<{
    questionId: string;
    questionKey: string;
    kind: SurveyQuestionKind;
    label: string;
    selectedValues: string[] | null;
    otherText: string;
    textValue: string;
  }[]>`
    select q.id as "questionId",
           q.question_key as "questionKey",
           q.kind,
           q.label,
           pa.selected_values as "selectedValues",
           pa.other_text as "otherText",
           pa.text_value as "textValue"
    from public.survey_questions q
    join public.profile_answers pa
      on pa.question_id = q.id and pa.profile_id = ${profileId}
    where q.hidden = false
    order by q.sort_order asc, q.created_at asc
  `;

  const surveySections: MemberProfileSurveySection[] = answerRows
    .map((ans) => ({
      questionId: ans.questionId,
      questionKey: ans.questionKey,
      kind: ans.kind,
      label: ans.label,
      selectedValues: ans.selectedValues ?? [],
      otherText: (ans.otherText ?? "").trim(),
      textValue: (ans.textValue ?? "").trim(),
    }))
    .filter(
      (sec) => sec.selectedValues.length > 0 || sec.otherText.length > 0 || sec.textValue.length > 0,
    );

  const activityItems: MemberProfileActivityItem[] = [];
  if (row.showActivity) {
    const legacyPosts = await sql<{
      id: string;
      threadTitle: string;
      bodyMarkdown: string;
      occurredAt: Date;
    }[]>`
      select lp.id,
             coalesce(lt.title, 'Legacy forum post') as "threadTitle",
             lp.body_markdown as "bodyMarkdown",
             lp.legacy_created_at as "occurredAt"
      from public.legacy_forum_posts lp
      left join public.legacy_forum_threads lt on lt.id = lp.thread_id
      where lp.author_profile_id = ${profileId}
      order by lp.legacy_created_at desc
      limit 5
    `;

    for (const post of legacyPosts) {
      activityItems.push({
        id: post.id,
        kind: "forum_post",
        title: post.threadTitle,
        excerpt: post.bodyMarkdown.slice(0, 200),
        occurredAt: new Date(post.occurredAt),
      });
    }

    const legacyResources = await sql<{
      id: string;
      title: string;
      summary: string;
      occurredAt: Date;
    }[]>`
      select id,
             title,
             summary,
             coalesce(legacy_published_at, created_at) as "occurredAt"
      from public.legacy_resources
      where author_profile_id = ${profileId}
      order by coalesce(legacy_published_at, created_at) desc
      limit 5
    `;

    for (const res of legacyResources) {
      activityItems.push({
        id: res.id,
        kind: "resource",
        title: res.title,
        excerpt: res.summary.slice(0, 200),
        occurredAt: new Date(res.occurredAt),
      });
    }

    activityItems.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
  }

  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    displayName: row.displayName || `${row.firstName} ${row.lastName}`.trim() || "Member",
    avatarR2Key: row.avatarR2Key,
    shortBio: row.shortBio,
    introduction: row.introduction,
    location: row.location,
    countryCode: row.countryCode,
    timeZone: row.timeZone,
    email: row.email,
    contactLinks: parseContactLinksJson(row.contactLinks),
    showActivity: row.showActivity,
    allowDirectMessages: row.allowDirectMessages,
    affiliations,
    surveySections,
    activityItems: activityItems.slice(0, 8),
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
  affiliations: MemberProfileAffiliation[];
  organizations: OrgOption[];
  questions: SurveyQuestionItem[];
  answers: Record<string, SurveyAnswerValue>;
};

export async function getOwnProfileEditorData(
  sql: Db,
  userId: string,
  options: { includeHiddenSurvey?: boolean } = {},
): Promise<OwnProfileEditorData | null> {
  const [profile] = await sql<{
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatarR2Key: string | null;
    shortBio: string | null;
    introduction: string | null;
    location: string | null;
    countryCode: string | null;
    timeZone: string | null;
    showEmail: boolean;
    contactLinks: unknown;
  }[]>`
    select id,
           email,
           first_name as "firstName",
           last_name as "lastName",
           avatar_r2_key as "avatarR2Key",
           short_bio as "shortBio",
           introduction,
           location,
           country_code as "countryCode",
           time_zone as "timeZone",
           show_email as "showEmail",
           contact_links as "contactLinks"
    from public.profiles
    where id = ${userId}
    limit 1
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
    limit 1
  `;

  const affiliations = await sql<MemberProfileAffiliation[]>`
    select o.id as "organizationId",
           o.name,
           o.slug,
           o.website_url as "websiteUrl",
           o.logo_r2_key as "logoR2Key",
           po.role_title as "roleTitle"
    from public.profile_organizations po
    join public.organizations o on o.id = po.organization_id
    where po.profile_id = ${userId}
    order by po.sort_order asc, o.name asc
  `;

  const organizations = await sql<OrgOption[]>`
    select id,
           name,
           slug,
           website_url as "websiteUrl",
           logo_r2_key as "logoR2Key",
           description
    from public.organizations
    order by name asc
  `;

  const [questions, answers] = await Promise.all([
    listSurveyQuestions(sql, { includeHidden: options.includeHiddenSurvey }),
    getProfileSurveyAnswers(sql, userId),
  ]);

  return {
    profile: {
      id: profile.id,
      email: profile.email,
      firstName: profile.firstName,
      lastName: profile.lastName,
      avatarR2Key: profile.avatarR2Key,
      shortBio: profile.shortBio ?? "",
      introduction: profile.introduction ?? "",
      location: profile.location ?? "",
      countryCode: profile.countryCode ?? "US",
      timeZone: profile.timeZone ?? "",
      showEmail: profile.showEmail,
      contactLinks: parseContactLinksJson(profile.contactLinks),
    },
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
  await sql.begin(async (begun) => {
    const tx = begun as unknown as Db;

    let verifiedAvatarKey: string | null = null;
    if (profileInput.avatarR2Key && IMAGE_KEY.test(profileInput.avatarR2Key)) {
      const [media] = await tx<{ r2Key: string }[]>`
        select r2_key as "r2Key"
        from public.media_objects
        where r2_key = ${profileInput.avatarR2Key}
          and (uploader_id = ${userId} or scope = 'members')
        limit 1
      `;
      verifiedAvatarKey = media?.r2Key ?? null;
    }

    const displayName = `${profileInput.firstName} ${profileInput.lastName}`.trim();

    await tx`
      update public.profiles
      set first_name = ${profileInput.firstName},
          last_name = ${profileInput.lastName},
          display_name = ${displayName},
          location = ${profileInput.location},
          country_code = ${profileInput.countryCode},
          time_zone = ${profileInput.timeZone},
          short_bio = ${profileInput.shortBio},
          introduction = ${profileInput.introduction},
          avatar_r2_key = ${verifiedAvatarKey},
          show_email = ${profileInput.showEmail},
          -- tx.json encodes the array once; a JSON.stringify'd string would be encoded again, as a
          -- JSON string, which the column's array check rejects.
          contact_links = ${tx.json(profileInput.contactLinks)},
          profile_completed_at = coalesce(profile_completed_at, now()),
          updated_at = now()
      where id = ${userId}
    `;

    await tx`
      delete from public.profile_organizations
      where profile_id = ${userId}
    `;

    for (let idx = 0; idx < profileInput.affiliations.length; idx++) {
      const aff = profileInput.affiliations[idx]!;
      await tx`
        insert into public.profile_organizations (profile_id, organization_id, role_title, sort_order)
        select ${userId}, o.id, ${aff.roleTitle}, ${idx}
        from public.organizations o
        where o.id = ${aff.organizationId}
        on conflict (profile_id, organization_id) do update
        set role_title = excluded.role_title,
            sort_order = excluded.sort_order
      `;
    }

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

export async function createOrganization(
  sql: Db,
  userId: string,
  input: {
    name: string;
    websiteUrl: string | null;
    description: string;
    logoR2Key: string | null;
  },
): Promise<{ ok: true; organization: OrgOption } | { ok: false; error: string }> {
  const name = input.name.trim().slice(0, 120);
  if (name.length < 2) {
    return { ok: false, error: "Enter an organization name (at least 2 characters)." };
  }
  const safeWebsite = input.websiteUrl ? isSafePublicHttpUrl(input.websiteUrl) : null;
  if (input.websiteUrl && !safeWebsite) {
    return { ok: false, error: "Organization website must be a valid public http(s) URL." };
  }
  // Like avatars: only an image this member uploaded, or one shared with all members.
  let logoR2Key: string | null = null;
  if (input.logoR2Key && IMAGE_KEY.test(input.logoR2Key)) {
    const [media] = await sql<{ r2Key: string }[]>`
      select r2_key as "r2Key"
      from public.media_objects
      where r2_key = ${input.logoR2Key}
        and (uploader_id = ${userId} or scope = 'members')
      limit 1
    `;
    logoR2Key = media?.r2Key ?? null;
  }
  const description = input.description.trim().slice(0, 500);

  const [existing] = await sql<OrgOption[]>`
    select id,
           name,
           slug,
           website_url as "websiteUrl",
           logo_r2_key as "logoR2Key",
           description
    from public.organizations
    where lower(name) = lower(${name})
    limit 1
  `;
  if (existing) {
    return { ok: true, organization: existing };
  }

  const slug = `${slugifyOrganizationName(name)}-${crypto.randomUUID().slice(0, 6)}`;
  const [created] = await sql<OrgOption[]>`
    insert into public.organizations (slug, name, website_url, logo_r2_key, description, created_by)
    values (${slug}, ${name}, ${safeWebsite}, ${logoR2Key}, ${description}, ${userId})
    returning id,
              name,
              slug,
              website_url as "websiteUrl",
              logo_r2_key as "logoR2Key",
              description
  `;
  return { ok: true, organization: created! };
}

/**
 * The organization a returning member's old profile named, while they're still in the welcome
 * profile step and haven't already listed an organization of that name. Null otherwise.
 */
export async function getArchiveOrganizationSuggestion(sql: Db, userId: string): Promise<string | null> {
  const [row] = await sql<{ organization: string }[]>`
    select trim(a.organization) as organization
    from public.user_archive a
    join public.profiles p on p.id = a.claimed_by_user_id
    where a.claimed_by_user_id = ${userId}
      and p.profile_completed_at is null
      and length(trim(coalesce(a.organization, ''))) >= 2
      and not exists (
        select 1
        from public.profile_organizations po
        join public.organizations o on o.id = po.organization_id
        where po.profile_id = ${userId}
          and lower(o.name) = lower(trim(a.organization))
      )
    limit 1
  `;
  return row?.organization ?? null;
}

/** Lists the named organization on the member's profile, creating it if no organization has that name. */
export async function addOrganizationByName(sql: Db, userId: string, name: string): Promise<void> {
  const result = await createOrganization(sql, userId, {
    name,
    websiteUrl: null,
    description: "",
    logoR2Key: null,
  });
  if (!result.ok) return;
  await sql`
    insert into public.profile_organizations (profile_id, organization_id)
    values (${userId}, ${result.organization.id})
    on conflict do nothing
  `;
}
