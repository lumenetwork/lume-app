/** Returning members' records from the old site, and handing one over to the member it belongs to. */
import type { Db } from "~/lib/db.server";
import { oneYearFrom } from "~/lib/membership.server";
import { safePublicUrl } from "~/lib/public-url";
import { normalizeEmail } from "~/lib/validation";

/** Whether an email belongs to a returning member who hasn't claimed their record yet. */
export async function hasUnclaimedArchive(sql: Db, rawEmail: string | null): Promise<boolean> {
  const rows = await sql`
    select 1 from public.user_archive where email = ${normalizeEmail(rawEmail)} and claimed_by_user_id is null
  `;
  return rows.length > 0;
}

/**
 * Claims the unclaimed `user_archive` record matching a verified sign-in's email, in one
 * transaction. The sign-in proved the member owns the email, which is all claiming ever checked.
 *
 * The archive's name, photo, bio (as the introduction), location and website fill the profile's
 * empty fields, so the welcome steps open prefilled; a member who already has a profile keeps what
 * they wrote. The archive's organization is offered in the welcome steps instead, since adding it
 * can create an organization every member sees. The profile
 * turns active, as `archive_claim` unless it was already activated another way, and gets default
 * preferences and, unless it has one, a 1-year complimentary relaunch term. A still-pending
 * application is approved, since the claim activated the member. The archive's connections,
 * posts, events and resources move to the profile.
 *
 * A deactivated account isn't claimed for; `claimed: false` also means no unclaimed record matched.
 */
export async function claimArchiveForUser(
  sql: Db,
  viewer: { userId: string; email: string | null },
): Promise<{ claimed: boolean }> {
  const email = normalizeEmail(viewer.email);
  if (!email) return { claimed: false };

  return sql.begin<{ claimed: boolean }>(async (tx) => {
    const [archive] = await tx<{
      id: string;
      firstName: string | null;
      lastName: string | null;
      displayName: string;
      avatarR2Key: string | null;
      bio: string | null;
      location: string | null;
      countryCode: string | null;
      website: string | null;
      legacyJoinedAt: Date | null;
    }[]>`
      select id,
             first_name as "firstName",
             last_name as "lastName",
             display_name as "displayName",
             avatar_r2_key as "avatarR2Key",
             bio,
             location,
             country_code as "countryCode",
             website,
             legacy_joined_at as "legacyJoinedAt"
      from public.user_archive
      where email = ${email} and claimed_by_user_id is null
      for update
    `;
    if (!archive) return { claimed: false };

    const [current] = await tx<{ status: string }[]>`
      select status from public.profiles where id = ${viewer.userId} for update
    `;
    if (current?.status === "deactivated") return { claimed: false };

    const parts = archive.displayName.trim().split(/\s+/);
    const firstName = archive.firstName || parts[0] || "";
    const lastName = archive.lastName || (parts.length > 1 ? parts.slice(1).join(" ") : "");
    // The old bio becomes the introduction only. The short bio is a one-line card summary the
    // member writes; a cut-off copy of the old bio would read as broken.
    const bio = archive.bio?.trim() || null;
    const website = safePublicUrl(archive.website);
    const contactLinks = website ? [{ kind: "website", label: "Website", url: website }] : [];

    await tx`
      insert into public.profiles (
        id, email, first_name, last_name, display_name, avatar_r2_key, introduction,
        location, country_code, contact_links, status, activation_source, joined_at
      )
      values (
        ${viewer.userId}, ${email}, ${firstName}, ${lastName}, ${archive.displayName}, ${archive.avatarR2Key},
        ${bio}, ${archive.location}, ${archive.countryCode}, ${tx.json(contactLinks)}, 'active', 'archive_claim',
        ${archive.legacyJoinedAt}
      )
      on conflict (id) do update
      set first_name = coalesce(nullif(public.profiles.first_name, ''), excluded.first_name),
          last_name = coalesce(nullif(public.profiles.last_name, ''), excluded.last_name),
          display_name = coalesce(nullif(public.profiles.display_name, ''), excluded.display_name),
          avatar_r2_key = coalesce(public.profiles.avatar_r2_key, excluded.avatar_r2_key),
          introduction = coalesce(nullif(public.profiles.introduction, ''), excluded.introduction),
          location = coalesce(nullif(public.profiles.location, ''), excluded.location),
          country_code = coalesce(public.profiles.country_code, excluded.country_code),
          contact_links = case
            when jsonb_array_length(public.profiles.contact_links) = 0 then excluded.contact_links
            else public.profiles.contact_links
          end,
          status = 'active',
          activation_source = coalesce(public.profiles.activation_source, 'archive_claim'),
          -- The earlier date, if they joined again before claiming; least() skips a null.
          joined_at = least(public.profiles.joined_at, excluded.joined_at),
          updated_at = now()
    `;
    await tx`
      insert into public.member_preferences (profile_id)
      values (${viewer.userId})
      on conflict (profile_id) do nothing
    `;
    await tx`
      insert into public.membership_periods (profile_id, ends_at, kind)
      select ${viewer.userId}, ${oneYearFrom()}, 'complimentary_relaunch'
      where not exists (select 1 from public.membership_periods where profile_id = ${viewer.userId})
    `;
    await tx`
      update public.applications
      set status = 'approved',
          reviewed_at = now(),
          review_note = 'Approved by claiming an archive record'
      where profile_id = ${viewer.userId} and status = 'pending'
    `;
    await tx`
      update public.user_archive
      set claimed_by_user_id = ${viewer.userId},
          claimed_at = now()
      where id = ${archive.id}
    `;
    await transferArchiveOwnership(tx, archive.id, viewer.userId);
    return { claimed: true };
  });
}

/**
 * Transfers migrated `connections`, legacy forum content, events, resources, survey attributes,
 * and avatar ownership from an unclaimed `user_archive` row to a freshly claimed `profiles.id`.
 */
async function transferArchiveOwnership(
  tx: Db,
  archiveId: string,
  profileId: string,
): Promise<void> {
  // Remove any edge that would become a self-loop once archiveId upgrades to profileId.
  await tx`
    delete from public.connections
    where (source_archive_id = ${archiveId} and target_profile_id = ${profileId})
       or (target_archive_id = ${archiveId} and source_profile_id = ${profileId})
  `;

  // Merge outgoing archive edges that collide with an existing edge owned by profileId.
  await tx`
    update public.connections existing
    set strength = greatest(existing.strength, dup.strength),
        reason = case
          when length(trim(existing.reason)) > 0 then existing.reason
          else dup.reason
        end,
        updated_at = now()
    from public.connections dup
    where dup.source_archive_id = ${archiveId}
      and existing.source_profile_id = ${profileId}
      and existing.target_profile_id is not distinct from dup.target_profile_id
      and existing.target_archive_id is not distinct from dup.target_archive_id
  `;
  await tx`
    delete from public.connections dup
    using public.connections existing
    where dup.source_archive_id = ${archiveId}
      and existing.source_profile_id = ${profileId}
      and existing.target_profile_id is not distinct from dup.target_profile_id
      and existing.target_archive_id is not distinct from dup.target_archive_id
  `;

  // Merge incoming archive edges that collide with an existing edge targeting profileId.
  await tx`
    update public.connections existing
    set strength = greatest(existing.strength, dup.strength),
        reason = case
          when length(trim(existing.reason)) > 0 then existing.reason
          else dup.reason
        end,
        updated_at = now()
    from public.connections dup
    where dup.target_archive_id = ${archiveId}
      and existing.target_profile_id = ${profileId}
      and existing.source_profile_id is not distinct from dup.source_profile_id
      and existing.source_archive_id is not distinct from dup.source_archive_id
  `;
  await tx`
    delete from public.connections dup
    using public.connections existing
    where dup.target_archive_id = ${archiveId}
      and existing.target_profile_id = ${profileId}
      and existing.source_profile_id is not distinct from dup.source_profile_id
      and existing.source_archive_id is not distinct from dup.source_archive_id
  `;

  await tx`
    update public.connections
    set source_profile_id = ${profileId},
        source_archive_id = null,
        updated_at = now()
    where source_archive_id = ${archiveId}
  `;

  await tx`
    update public.connections
    set target_profile_id = ${profileId},
        target_archive_id = null,
        updated_at = now()
    where target_archive_id = ${archiveId}
  `;

  await tx`
    update public.legacy_forum_threads
    set author_profile_id = ${profileId}
    where author_archive_id = ${archiveId} and author_profile_id is null
  `;

  await tx`
    update public.legacy_forum_posts
    set author_profile_id = ${profileId}
    where author_archive_id = ${archiveId} and author_profile_id is null
  `;

  await tx`
    update public.legacy_events
    set host_profile_id = ${profileId}
    where host_archive_id = ${archiveId} and host_profile_id is null
  `;

  await tx`
    update public.legacy_resources
    set author_profile_id = ${profileId}
    where author_archive_id = ${archiveId} and author_profile_id is null
  `;

  await tx`
    update public.legacy_survey_attributes
    set profile_id = ${profileId},
        updated_at = now()
    where archive_id = ${archiveId} and profile_id is null
  `;

  await tx`
    update public.media_objects m
    set uploader_id = ${profileId}
    from public.user_archive a
    where a.id = ${archiveId}
      and m.r2_key = a.avatar_r2_key
      and m.uploader_id is null
  `;
}
