import type { Db } from "~/lib/db.server";
import { usableImageKey } from "~/lib/media.server";
import { type OrgOption, slugifyOrganizationName } from "~/lib/organizations";
import type { OrgAffiliationInput } from "~/lib/profile-form";
import { safePublicUrl } from "~/lib/public-url";

/** An organization's columns as an `OrgOption`. */
const organizationColumns = (sql: Db) => sql`
  id, name, slug, website_url as "websiteUrl", logo_r2_key as "logoR2Key", description
`;

export async function listOrganizations(sql: Db): Promise<OrgOption[]> {
  return sql<OrgOption[]>`select ${organizationColumns(sql)} from public.organizations order by name`;
}

/** An organization a member lists on their profile, and what they do there. */
export type Affiliation = {
  organizationId: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  logoR2Key: string | null;
  roleTitle: string;
};

/** The organizations a member lists, in the order they put them. */
export async function listAffiliations(sql: Db, profileId: string): Promise<Affiliation[]> {
  return sql<Affiliation[]>`
    select o.id as "organizationId",
           o.name,
           o.slug,
           o.website_url as "websiteUrl",
           o.logo_r2_key as "logoR2Key",
           po.role_title as "roleTitle"
    from public.profile_organizations po
    join public.organizations o on o.id = po.organization_id
    where po.profile_id = ${profileId}
    order by po.sort_order, o.name
  `;
}

/** Replaces the organizations a member lists. Any that no longer exist are left out. */
export async function replaceAffiliations(tx: Db, profileId: string, affiliations: OrgAffiliationInput[]): Promise<void> {
  await tx`delete from public.profile_organizations where profile_id = ${profileId}`;
  for (const [order, { organizationId, roleTitle }] of affiliations.entries()) {
    await tx`
      insert into public.profile_organizations (profile_id, organization_id, role_title, sort_order)
      select ${profileId}, id, ${roleTitle}, ${order} from public.organizations where id = ${organizationId}
    `;
  }
}

/** Adds an organization for every member to see, or finds the one that already has its name. */
export async function createOrganization(
  sql: Db,
  userId: string,
  input: { name: string; websiteUrl: string | null; description: string; logoR2Key: string | null },
): Promise<{ ok: true; organization: OrgOption } | { ok: false; error: string }> {
  const name = input.name.trim().slice(0, 120);
  if (name.length < 2) {
    return { ok: false, error: "Enter an organization name (at least 2 characters)." };
  }
  const website = safePublicUrl(input.websiteUrl);
  if (input.websiteUrl && !website) {
    return { ok: false, error: "Organization website must be a valid public http(s) URL." };
  }

  const [existing] = await sql<OrgOption[]>`
    select ${organizationColumns(sql)} from public.organizations where lower(name) = lower(${name})
  `;
  if (existing) return { ok: true, organization: existing };

  const slug = `${slugifyOrganizationName(name)}-${crypto.randomUUID().slice(0, 6)}`;
  const logoKey = await usableImageKey(sql, userId, input.logoR2Key);
  const [created] = await sql<OrgOption[]>`
    insert into public.organizations (slug, name, website_url, logo_r2_key, description, created_by)
    values (${slug}, ${name}, ${website}, ${logoKey}, ${input.description.trim().slice(0, 500)}, ${userId})
    returning ${organizationColumns(sql)}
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
  const result = await createOrganization(sql, userId, { name, websiteUrl: null, description: "", logoR2Key: null });
  if (!result.ok) return;
  await sql`
    insert into public.profile_organizations (profile_id, organization_id)
    values (${userId}, ${result.organization.id})
    on conflict do nothing
  `;
}
