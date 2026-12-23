/** Returning members' records from the old site, and handing one over to the member it belongs to. */
import { approvePendingApplication } from "~/lib/applications.server";
import type { RecordAuthEvent } from "~/lib/auth-events.server";
import type { Db } from "~/lib/db.server";
import { grantMembership } from "~/lib/membership.server";
import { safePublicUrl } from "~/lib/public-url";
import { normalizeEmail } from "~/lib/validation";

/** Whether an email belongs to a returning member who hasn't claimed their record yet. */
export async function emailHasUnclaimedArchive(sql: Db, rawEmail: string | null): Promise<boolean> {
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
 * False when no unclaimed record matched, or for a deactivated account. How it went is recorded in
 * `auth_events`.
 */
export async function claimArchive(
  sql: Db,
  viewer: { userId: string; email: string | null },
  record: RecordAuthEvent,
): Promise<boolean> {
  const claimed = await moveArchiveToMember(sql, viewer);
  await record({
    kind: "claim",
    outcome: claimed ? "succeeded" : "failed",
    email: viewer.email,
    userId: viewer.userId,
    detail: claimed ? null : "not_claimable",
  });
  return claimed;
}

async function moveArchiveToMember(sql: Db, viewer: { userId: string; email: string | null }): Promise<boolean> {
  const email = normalizeEmail(viewer.email);
  if (!email) return false;

  return sql.begin(async (tx) => {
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
    if (!archive) return false;

    const [current] = await tx<{ status: string }[]>`
      select status from public.profiles where id = ${viewer.userId} for update
    `;
    if (current?.status === "deactivated") return false;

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
    await grantMembership(tx, viewer.userId);
    await approvePendingApplication(tx, viewer.userId, "Approved by claiming an archive record");
    await tx`
      update public.user_archive
      set claimed_by_user_id = ${viewer.userId},
          claimed_at = now()
      where id = ${archive.id}
    `;
    await transferArchiveOwnership(tx, archive.id, viewer.userId);
    return true;
  });
}

/**
 * Moves what the archive record holds to its member: connections, forum threads and posts, events,
 * resources, survey answers and the photo.
 */
async function transferArchiveOwnership(tx: Db, archiveId: string, profileId: string): Promise<void> {
  // A connection between the record and its own member would join them to themselves.
  await tx`
    delete from public.connections
    where (source_archive_id = ${archiveId} and target_profile_id = ${profileId})
       or (target_archive_id = ${archiveId} and source_profile_id = ${profileId})
  `;
  await moveConnections(tx, archiveId, profileId, { side: "source", other: "target" });
  await moveConnections(tx, archiveId, profileId, { side: "target", other: "source" });

  await tx`
    update public.legacy_forum_threads set author_profile_id = ${profileId}
    where author_archive_id = ${archiveId} and author_profile_id is null
  `;
  await tx`
    update public.legacy_forum_posts set author_profile_id = ${profileId}
    where author_archive_id = ${archiveId} and author_profile_id is null
  `;
  await tx`
    update public.legacy_events set host_profile_id = ${profileId}
    where host_archive_id = ${archiveId} and host_profile_id is null
  `;
  await tx`
    update public.legacy_resources set author_profile_id = ${profileId}
    where author_archive_id = ${archiveId} and author_profile_id is null
  `;
  await tx`
    update public.legacy_survey_attributes set profile_id = ${profileId}, updated_at = now()
    where archive_id = ${archiveId} and profile_id is null
  `;
  await tx`
    update public.media_objects m set uploader_id = ${profileId}
    from public.user_archive a
    where a.id = ${archiveId} and m.r2_key = a.avatar_r2_key and m.uploader_id is null
  `;
}

/**
 * Moves the connections that have the archive record on one side. Where the member already has one with
 * the same person, the two become one, at the closer depth and with the member's own words if any.
 */
async function moveConnections(
  tx: Db,
  archiveId: string,
  profileId: string,
  { side, other }: { side: "source" | "target"; other: "source" | "target" },
): Promise<void> {
  const profile = tx(`${side}_profile_id`);
  const archive = tx(`${side}_archive_id`);
  const samePair = tx`
    dup.${archive} = ${archiveId}
      and mine.${profile} = ${profileId}
      and mine.${tx(`${other}_profile_id`)} is not distinct from dup.${tx(`${other}_profile_id`)}
      and mine.${tx(`${other}_archive_id`)} is not distinct from dup.${tx(`${other}_archive_id`)}
  `;
  await tx`
    update public.connections mine
    set strength = greatest(mine.strength, dup.strength),
        reason = coalesce(nullif(btrim(mine.reason), ''), dup.reason),
        updated_at = now()
    from public.connections dup
    where ${samePair}
  `;
  await tx`delete from public.connections dup using public.connections mine where ${samePair}`;
  await tx`
    update public.connections
    set ${profile} = ${profileId}, ${archive} = null, updated_at = now()
    where ${archive} = ${archiveId}
  `;
}
