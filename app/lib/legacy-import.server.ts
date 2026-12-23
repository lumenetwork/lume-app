/**
 * Server-side legacy SQL & SumApp execution helpers:
 * - Idempotent transactional upserts into `user_archive`, `connections`, `legacy_*` tables, and
 *   `archived_gathering_registrations`
 * - Safe R2 avatar re-hosting with SSRF, size, and magic-byte verification
 * - Atomic post-claim ownership transfer when a returning member claims `user_archive`
 */
import type { Db } from "./db.server.ts";
import {
  deterministicMediaKey,
  type LegacyMemberRecord,
  type NormalizedLegacyDataset,
  type NormalizedSumAppDataset,
} from "./legacy-import.ts";
import { safePublicUrl } from "./public-url.ts";
import {
  extensionOf,
  looksLikeImage,
  MEDIA_TYPES,
  PHOTO_MAX_BYTES,
} from "./media.ts";

export type AvatarStorageAdapter = {
  putObject: (args: {
    key: string;
    body: Uint8Array;
    contentType: string;
    filename: string;
  }) => Promise<void>;
  fetchFn?: typeof fetch;
};

export type RehostedAvatar = {
  r2Key: string;
  filename: string;
  mimeType: string;
  byteSize: number;
};

const CONTENT_TYPE_TO_IMAGE_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

function inferImageExtension(url: string, contentType: string | null): string | null {
  const fromPath = extensionOf(new URL(url).pathname);
  if (fromPath && MEDIA_TYPES[fromPath]?.kind === "image") return fromPath;
  const mime = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  return CONTENT_TYPE_TO_IMAGE_EXT[mime] ?? null;
}

/**
 * Fetches an external HTTPS image URL, validates magic bytes and size (<= 5 MB), computes a
 * deterministic R2 key, and stores the bytes via the supplied adapter. Returns `null` cleanly if
 * the URL is unsafe, unreachable, too large, or fails image signature validation.
 */
export async function rehostLegacyAvatar(
  rawUrl: string,
  legacySource: string,
  legacyId: string,
  adapter: AvatarStorageAdapter,
): Promise<RehostedAvatar | null> {
  const safeUrl = safePublicUrl(rawUrl, { httpsOnly: true });
  if (!safeUrl) return null;

  const fetchImpl = adapter.fetchFn ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(safeUrl, { redirect: "error" });
  } catch {
    return null;
  }
  if (!response.ok) return null;

  const declaredLen = Number(response.headers.get("content-length") ?? 0);
  if (declaredLen > PHOTO_MAX_BYTES) return null;

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > PHOTO_MAX_BYTES) return null;

  const ext = inferImageExtension(safeUrl, response.headers.get("content-type"));
  if (!ext || !looksLikeImage(ext, bytes.subarray(0, 64))) return null;

  const contentType = MEDIA_TYPES[ext]!.type;
  const r2Key = deterministicMediaKey("avatar", legacySource, legacyId, ext);
  const filename = `${legacySource}-${legacyId}.${ext}`;

  await adapter.putObject({
    key: r2Key,
    body: bytes,
    contentType,
    filename,
  });

  return { r2Key, filename, mimeType: contentType, byteSize: bytes.byteLength };
}

/**
 * Resolves a member record into `public.user_archive` idempotently. Matches by `(legacy_source, legacy_id)`
 * first, then falls back to `email` so SumApp + Lume SQL imports share existing archive rows cleanly.
 */
async function upsertArchiveMember(
  tx: Db,
  member: LegacyMemberRecord,
  avatarR2Key: string | null,
): Promise<{ archiveId: string; claimedByUserId: string | null }> {
  if (member.email) {
    const [existingByEmail] = await tx<{ id: string; claimedByUserId: string | null }[]>`
      select id, claimed_by_user_id as "claimedByUserId"
      from public.user_archive
      where email = ${member.email}
      limit 1
    `;
    if (existingByEmail) {
      await tx`
        update public.user_archive
        set first_name = coalesce(nullif(first_name, ''), ${member.firstName}),
            last_name = coalesce(nullif(last_name, ''), ${member.lastName}),
            display_name = coalesce(nullif(display_name, ''), ${member.displayName}),
            avatar_r2_key = coalesce(avatar_r2_key, ${avatarR2Key}),
            legacy_avatar_url = coalesce(legacy_avatar_url, ${member.legacyAvatarUrl}),
            bio = coalesce(bio, ${member.bio}),
            location = coalesce(location, ${member.location}),
            country_code = coalesce(country_code, ${member.countryCode}),
            legacy_joined_at = coalesce(legacy_joined_at, ${member.legacyJoinedAt}),
            legacy_expires_at = coalesce(legacy_expires_at, ${member.legacyExpiresAt}),
            nickname = coalesce(nickname, ${member.nickname ?? null}),
            organization = coalesce(organization, ${member.organization ?? null}),
            website = coalesce(website, ${member.website ?? null}),
            membership_type = coalesce(membership_type, ${member.membershipType ?? null}),
            membership_rate = coalesce(membership_rate, ${member.membershipRate ?? null}),
            last_access_at = greatest(last_access_at, ${member.lastAccessAt ?? null})
        where id = ${existingByEmail.id}
      `;
      return { archiveId: existingByEmail.id, claimedByUserId: existingByEmail.claimedByUserId };
    }
  }

  const [upserted] = await tx<{ id: string; claimedByUserId: string | null }[]>`
    insert into public.user_archive (
      legacy_source, legacy_id, email, first_name, last_name, display_name,
      avatar_r2_key, legacy_avatar_url, bio, location, country_code,
      legacy_joined_at, legacy_expires_at,
      nickname, organization, website, membership_type, membership_rate, last_access_at
    )
    values (
      ${member.legacySource}, ${member.legacyId}, ${member.email}, ${member.firstName},
      ${member.lastName}, ${member.displayName}, ${avatarR2Key}, ${member.legacyAvatarUrl},
      ${member.bio}, ${member.location}, ${member.countryCode},
      ${member.legacyJoinedAt}, ${member.legacyExpiresAt},
      ${member.nickname ?? null}, ${member.organization ?? null}, ${member.website ?? null},
      ${member.membershipType ?? null}, ${member.membershipRate ?? null}, ${member.lastAccessAt ?? null}
    )
    on conflict (legacy_source, legacy_id) do update
    set email = coalesce(public.user_archive.email, excluded.email),
        first_name = coalesce(excluded.first_name, public.user_archive.first_name),
        last_name = coalesce(excluded.last_name, public.user_archive.last_name),
        display_name = excluded.display_name,
        avatar_r2_key = coalesce(excluded.avatar_r2_key, public.user_archive.avatar_r2_key),
        legacy_avatar_url = coalesce(excluded.legacy_avatar_url, public.user_archive.legacy_avatar_url),
        bio = coalesce(excluded.bio, public.user_archive.bio),
        location = coalesce(excluded.location, public.user_archive.location),
        country_code = coalesce(excluded.country_code, public.user_archive.country_code),
        legacy_joined_at = coalesce(public.user_archive.legacy_joined_at, excluded.legacy_joined_at),
        legacy_expires_at = coalesce(excluded.legacy_expires_at, public.user_archive.legacy_expires_at),
        nickname = coalesce(excluded.nickname, public.user_archive.nickname),
        organization = coalesce(excluded.organization, public.user_archive.organization),
        website = coalesce(excluded.website, public.user_archive.website),
        membership_type = coalesce(excluded.membership_type, public.user_archive.membership_type),
        membership_rate = coalesce(excluded.membership_rate, public.user_archive.membership_rate),
        last_access_at = greatest(excluded.last_access_at, public.user_archive.last_access_at)
    returning id, claimed_by_user_id as "claimedByUserId"
  `;

  return { archiveId: upserted!.id, claimedByUserId: upserted!.claimedByUserId };
}

export type LegacyExecutionReport = {
  membersUpserted: number;
  /** Members given a photo in R2, rehosted here or stored beforehand. */
  avatarsLinked: number;
  categoriesUpserted: number;
  threadsUpserted: number;
  postsUpserted: number;
  eventsUpserted: number;
  resourcesUpserted: number;
  referrersLinked: number;
  gatheringRegistrationsUpserted: number;
};

/**
 * Executes an idempotent import of normalized legacy SQL records inside a single transaction.
 */
export async function executeLegacyLumeImport(
  sql: Db,
  dataset: NormalizedLegacyDataset,
  options: {
    avatarAdapter?: AvatarStorageAdapter;
    /** Photos already stored in R2, by member legacy ID. */
    storedAvatars?: Map<string, RehostedAvatar>;
  } = {},
): Promise<LegacyExecutionReport> {
  const avatarMap = new Map<string, RehostedAvatar>(options.storedAvatars ?? []);
  if (options.avatarAdapter) {
    for (const member of dataset.members) {
      if (!member.legacyAvatarUrl || avatarMap.has(member.legacyId)) continue;
      const saved = await rehostLegacyAvatar(
        member.legacyAvatarUrl,
        member.legacySource,
        member.legacyId,
        options.avatarAdapter,
      );
      if (saved) avatarMap.set(member.legacyId, saved);
    }
  }

  return sql.begin(async (begun) => {
    const tx = begun as unknown as Db;
    const memberIds = new Map<string, { archiveId: string; claimedByUserId: string | null }>();

    for (const member of dataset.members) {
      const rehosted = avatarMap.get(member.legacyId) ?? null;
      if (rehosted) {
        await tx`
          insert into public.media_objects (r2_key, scope, filename, mime_type, byte_size)
          values (${rehosted.r2Key}, 'members', ${rehosted.filename}, ${rehosted.mimeType}, ${rehosted.byteSize})
          on conflict (r2_key) do nothing
        `;
      }
      const resolved = await upsertArchiveMember(tx, member, rehosted?.r2Key ?? null);
      memberIds.set(member.legacyId, resolved);
    }

    const categoryIds = new Map<string, string>();
    for (const category of dataset.categories) {
      const [row] = await tx<{ id: string }[]>`
        insert into public.legacy_forum_categories (
          legacy_source, legacy_id, slug, name, description, is_introductions, sort_order, legacy_created_at
        )
        values (
          ${category.legacySource}, ${category.legacyId}, ${category.slug}, ${category.name},
          ${category.description}, ${category.isIntroductions}, ${category.sortOrder}, ${category.legacyCreatedAt}
        )
        on conflict (legacy_source, legacy_id) do update
        set slug = excluded.slug,
            name = excluded.name,
            description = excluded.description,
            is_introductions = excluded.is_introductions,
            sort_order = excluded.sort_order,
            legacy_created_at = coalesce(public.legacy_forum_categories.legacy_created_at, excluded.legacy_created_at)
        returning id
      `;
      categoryIds.set(category.legacyId, row!.id);
    }

    const threadIds = new Map<string, string>();
    for (const thread of dataset.threads) {
      const author = thread.authorLegacyId ? memberIds.get(thread.authorLegacyId) : undefined;
      const categoryId = thread.categoryLegacyId ? (categoryIds.get(thread.categoryLegacyId) ?? null) : null;
      const [row] = await tx<{ id: string }[]>`
        insert into public.legacy_forum_threads (
          legacy_source, legacy_id, category_id, title, slug,
          author_archive_id, author_profile_id, is_pinned, is_locked,
          legacy_created_at, legacy_updated_at
        )
        values (
          ${thread.legacySource}, ${thread.legacyId}, ${categoryId}, ${thread.title}, ${thread.slug},
          ${author?.archiveId ?? null}, ${author?.claimedByUserId ?? null},
          ${thread.isPinned}, ${thread.isLocked}, ${thread.legacyCreatedAt}, ${thread.legacyUpdatedAt}
        )
        on conflict (legacy_source, legacy_id) do update
        set category_id = coalesce(excluded.category_id, public.legacy_forum_threads.category_id),
            title = excluded.title,
            slug = excluded.slug,
            author_archive_id = coalesce(public.legacy_forum_threads.author_archive_id, excluded.author_archive_id),
            author_profile_id = coalesce(public.legacy_forum_threads.author_profile_id, excluded.author_profile_id),
            is_pinned = excluded.is_pinned,
            is_locked = excluded.is_locked,
            legacy_updated_at = coalesce(excluded.legacy_updated_at, public.legacy_forum_threads.legacy_updated_at)
        returning id
      `;
      threadIds.set(thread.legacyId, row!.id);
    }

    const postIds = new Map<string, string>();
    for (const post of dataset.posts) {
      const threadId = threadIds.get(post.threadLegacyId);
      if (!threadId) continue;
      const author = post.authorLegacyId ? memberIds.get(post.authorLegacyId) : undefined;
      const [row] = await tx<{ id: string }[]>`
        insert into public.legacy_forum_posts (
          legacy_source, legacy_id, thread_id, author_archive_id, author_profile_id,
          body_markdown, raw_html, legacy_created_at, legacy_updated_at
        )
        values (
          ${post.legacySource}, ${post.legacyId}, ${threadId},
          ${author?.archiveId ?? null}, ${author?.claimedByUserId ?? null},
          ${post.bodyMarkdown}, ${post.rawHtml}, ${post.legacyCreatedAt}, ${post.legacyUpdatedAt}
        )
        on conflict (legacy_source, legacy_id) do update
        set body_markdown = excluded.body_markdown,
            raw_html = coalesce(excluded.raw_html, public.legacy_forum_posts.raw_html),
            author_archive_id = coalesce(public.legacy_forum_posts.author_archive_id, excluded.author_archive_id),
            author_profile_id = coalesce(public.legacy_forum_posts.author_profile_id, excluded.author_profile_id),
            legacy_updated_at = coalesce(excluded.legacy_updated_at, public.legacy_forum_posts.legacy_updated_at)
        returning id
      `;
      postIds.set(post.legacyId, row!.id);
    }

    for (const post of dataset.posts) {
      if (!post.parentPostLegacyId) continue;
      const id = postIds.get(post.legacyId);
      const parentId = postIds.get(post.parentPostLegacyId);
      if (!id || !parentId || id === parentId) continue;
      await tx`
        update public.legacy_forum_posts
        set parent_post_id = ${parentId}
        where id = ${id} and parent_post_id is null
      `;
    }

    for (const event of dataset.events) {
      const host = event.hostLegacyId ? memberIds.get(event.hostLegacyId) : undefined;
      await tx`
        insert into public.legacy_events (
          legacy_source, legacy_id, title, summary, description, location,
          external_url, recording_url, host_archive_id, host_profile_id,
          starts_at, ends_at, time_zone, visibility
        )
        values (
          ${event.legacySource}, ${event.legacyId}, ${event.title}, ${event.summary},
          ${event.description}, ${event.location}, ${event.externalUrl}, ${event.recordingUrl},
          ${host?.archiveId ?? null}, ${host?.claimedByUserId ?? null},
          ${event.startsAt}, ${event.endsAt}, ${event.timeZone}, ${event.visibility}
        )
        on conflict (legacy_source, legacy_id) do update
        set title = excluded.title,
            summary = excluded.summary,
            description = excluded.description,
            location = excluded.location,
            external_url = excluded.external_url,
            recording_url = excluded.recording_url,
            host_archive_id = coalesce(public.legacy_events.host_archive_id, excluded.host_archive_id),
            host_profile_id = coalesce(public.legacy_events.host_profile_id, excluded.host_profile_id),
            starts_at = excluded.starts_at,
            ends_at = excluded.ends_at,
            time_zone = excluded.time_zone,
            visibility = excluded.visibility
      `;
    }

    for (const resource of dataset.resources) {
      const author = resource.authorLegacyId ? memberIds.get(resource.authorLegacyId) : undefined;
      await tx`
        insert into public.legacy_resources (
          legacy_source, legacy_id, title, summary, body_markdown, kind,
          external_url, tags, author_archive_id, author_profile_id, legacy_published_at, visibility
        )
        values (
          ${resource.legacySource}, ${resource.legacyId}, ${resource.title}, ${resource.summary},
          ${resource.bodyMarkdown}, ${resource.kind}, ${resource.externalUrl}, ${resource.tags},
          ${author?.archiveId ?? null}, ${author?.claimedByUserId ?? null},
          ${resource.legacyPublishedAt}, ${resource.visibility}
        )
        on conflict (legacy_source, legacy_id) do update
        set title = excluded.title,
            summary = excluded.summary,
            body_markdown = excluded.body_markdown,
            kind = excluded.kind,
            external_url = excluded.external_url,
            tags = excluded.tags,
            author_archive_id = coalesce(public.legacy_resources.author_archive_id, excluded.author_archive_id),
            author_profile_id = coalesce(public.legacy_resources.author_profile_id, excluded.author_profile_id),
            legacy_published_at = coalesce(excluded.legacy_published_at, public.legacy_resources.legacy_published_at),
            visibility = excluded.visibility
      `;
    }

    // Referrers are members too, so they link once every member has a row.
    let referrersLinked = 0;
    for (const member of dataset.members) {
      const referrer = member.membershipReferrerLegacyId ? memberIds.get(member.membershipReferrerLegacyId) : undefined;
      const self = memberIds.get(member.legacyId);
      if (!referrer || !self || referrer.archiveId === self.archiveId) continue;
      await tx`
        update public.user_archive
        set membership_referrer_id = ${referrer.archiveId}
        where id = ${self.archiveId}
      `;
      referrersLinked++;
    }

    let gatheringRegistrationsUpserted = 0;
    for (const registration of dataset.gatheringRegistrations ?? []) {
      const member = registration.memberLegacyId ? memberIds.get(registration.memberLegacyId) : undefined;
      await tx`
        insert into public.archived_gathering_registrations (
          legacy_source, legacy_entry_id, gathering_year, gathering, archive_id,
          first_name, last_name, ticket, payment_status, registered_at
        )
        values (
          ${registration.legacySource}, ${registration.legacyEntryId}, ${registration.gatheringYear},
          ${registration.gathering}, ${member?.archiveId ?? null}, ${registration.firstName},
          ${registration.lastName}, ${registration.ticket}, ${registration.paymentStatus}, ${registration.registeredAt}
        )
        on conflict (legacy_source, legacy_entry_id) do update
        set gathering_year = excluded.gathering_year,
            gathering = excluded.gathering,
            archive_id = coalesce(excluded.archive_id, public.archived_gathering_registrations.archive_id),
            first_name = excluded.first_name,
            last_name = excluded.last_name,
            ticket = excluded.ticket,
            payment_status = excluded.payment_status,
            registered_at = excluded.registered_at
      `;
      gatheringRegistrationsUpserted++;
    }

    return {
      membersUpserted: memberIds.size,
      avatarsLinked: avatarMap.size,
      categoriesUpserted: categoryIds.size,
      threadsUpserted: threadIds.size,
      postsUpserted: postIds.size,
      eventsUpserted: dataset.events.length,
      resourcesUpserted: dataset.resources.length,
      referrersLinked,
      gatheringRegistrationsUpserted,
    };
  }) as Promise<LegacyExecutionReport>;
}

export type SumAppExecutionReport = {
  membersUpserted: number;
  attributesUpserted: number;
  edgesUpserted: number;
};

/**
 * Executes an idempotent import of normalized SumApp members, survey attributes, and `connections`
 * inside a single transaction.
 */
export async function executeSumAppImport(
  sql: Db,
  dataset: NormalizedSumAppDataset,
): Promise<SumAppExecutionReport> {
  return sql.begin(async (begun) => {
    const tx = begun as unknown as Db;
    const resolvedMembers = new Map<string, { archiveId: string; claimedByUserId: string | null }>();

    for (const member of dataset.members) {
      const resolved = await upsertArchiveMember(tx, member, null);
      resolvedMembers.set(member.legacyId, resolved);
    }

    for (const attr of dataset.surveyAttributes) {
      const owner = resolvedMembers.get(attr.memberLegacyId);
      if (!owner) continue;
      await tx`
        insert into public.legacy_survey_attributes (
          archive_id, profile_id, legacy_source, question_key, question_label,
          answer_values, raw_text, updated_at
        )
        values (
          ${owner.archiveId}, ${owner.claimedByUserId}, ${attr.legacySource},
          ${attr.questionKey}, ${attr.questionLabel}, ${attr.answerValues}, ${attr.rawText}, now()
        )
        on conflict (archive_id, legacy_source, question_key) do update
        set profile_id = coalesce(public.legacy_survey_attributes.profile_id, excluded.profile_id),
            question_label = excluded.question_label,
            answer_values = excluded.answer_values,
            raw_text = excluded.raw_text,
            updated_at = now()
      `;
    }

    let edgesUpserted = 0;
    for (const edge of dataset.edges) {
      const source = resolvedMembers.get(edge.sourceMemberLegacyId);
      const target = resolvedMembers.get(edge.targetMemberLegacyId);
      if (!source || !target) continue;

      const sourceProfileId = source.claimedByUserId;
      const sourceArchiveId = source.claimedByUserId ? null : source.archiveId;
      const targetProfileId = target.claimedByUserId;
      const targetArchiveId = target.claimedByUserId ? null : target.archiveId;

      if (sourceProfileId && targetProfileId && sourceProfileId === targetProfileId) continue;
      if (sourceArchiveId && targetArchiveId && sourceArchiveId === targetArchiveId) continue;

      await tx`
        insert into public.connections (
          source_profile_id, source_archive_id,
          target_profile_id, target_archive_id,
          strength, reason, origin, legacy_source, legacy_id
        )
        values (
          ${sourceProfileId}, ${sourceArchiveId},
          ${targetProfileId}, ${targetArchiveId},
          ${edge.strength}, ${edge.reason}, 'sumapp', ${edge.legacySource}, ${edge.legacyId}
        )
        on conflict (legacy_source, legacy_id) where legacy_source is not null and legacy_id is not null do update
        set source_profile_id = excluded.source_profile_id,
            source_archive_id = excluded.source_archive_id,
            target_profile_id = excluded.target_profile_id,
            target_archive_id = excluded.target_archive_id,
            strength = greatest(public.connections.strength, excluded.strength),
            reason = case when length(trim(excluded.reason)) > 0 then excluded.reason else public.connections.reason end,
            updated_at = now()
      `;
      edgesUpserted++;
    }

    return {
      membersUpserted: resolvedMembers.size,
      attributesUpserted: dataset.surveyAttributes.length,
      edgesUpserted,
    };
  }) as Promise<SumAppExecutionReport>;
}

/**
 * Transfers migrated `connections`, legacy forum content, events, resources, survey attributes,
 * and avatar ownership from an unclaimed `user_archive` row to a freshly claimed `profiles.id`.
 */
export async function transferArchiveOwnership(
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
