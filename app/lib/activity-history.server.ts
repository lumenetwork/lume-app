import type { Db } from "~/lib/db.server";

/**
 * A returning member's activity from before the relaunch: what claiming their archive record
 * moved onto their profile. Imported connections carry a `legacy_source` or the SumApp origin;
 * connections made since don't.
 */

export type ActivityHistorySummary = {
  firstJoined: string | null;
  threads: number;
  posts: number;
  eventsHosted: number;
  resources: number;
  connections: number;
};

/** Counts for the dashboard card, or null when the member claimed no archive record. */
export async function getActivityHistorySummary(sql: Db, profileId: string): Promise<ActivityHistorySummary | null> {
  const [row] = await sql<(Omit<ActivityHistorySummary, "firstJoined"> & { firstJoined: Date | null })[]>`
    select a.legacy_joined_at as "firstJoined",
           (select count(*)::int from public.legacy_forum_threads where author_profile_id = ${profileId}) as threads,
           (select count(*)::int from public.legacy_forum_posts where author_profile_id = ${profileId}) as posts,
           (select count(*)::int from public.legacy_events where host_profile_id = ${profileId}) as "eventsHosted",
           (select count(*)::int from public.legacy_resources where author_profile_id = ${profileId}) as resources,
           (select count(*)::int from public.connections c
             where (c.source_profile_id = ${profileId} or c.target_profile_id = ${profileId})
               and (c.legacy_source is not null or c.origin = 'sumapp')) as connections
    from public.user_archive a
    where a.claimed_by_user_id = ${profileId}
    limit 1
  `;
  if (!row) return null;
  return { ...row, firstJoined: row.firstJoined ? new Date(row.firstJoined).toISOString().slice(0, 4) : null };
}

export type ActivityHistory = {
  summary: ActivityHistorySummary;
  threads: { id: string; title: string; category: string | null; date: string | null }[];
  posts: { id: string; threadTitle: string; excerpt: string; date: string | null }[];
  events: { id: string; title: string; date: string }[];
  resources: { id: string; title: string; kind: string; url: string | null; date: string | null }[];
  connections: { id: string; name: string }[];
};

const day = (value: Date | null) => (value ? new Date(value).toISOString().slice(0, 10) : null);

/** Imported text is untrusted: excerpts are plain text, which React escapes. */
function excerpt(text: string, max = 240): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const chars = [...flat];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : flat;
}

/** Only web links; anything else, such as a `javascript:` URL, isn't linked. */
function webUrl(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/** The full history for `/my-activity-history`, newest first, or null without an archive record. */
export async function getActivityHistory(sql: Db, profileId: string): Promise<ActivityHistory | null> {
  const summary = await getActivityHistorySummary(sql, profileId);
  if (!summary) return null;

  const [threads, posts, events, resources, connections] = await Promise.all([
    sql<{ id: string; title: string; category: string | null; createdAt: Date | null }[]>`
      select t.id, t.title, c.name as category, t.legacy_created_at as "createdAt"
      from public.legacy_forum_threads t
      left join public.legacy_forum_categories c on c.id = t.category_id
      where t.author_profile_id = ${profileId}
      order by t.legacy_created_at desc nulls last
    `,
    sql<{ id: string; threadTitle: string; body: string; createdAt: Date | null }[]>`
      select p.id, t.title as "threadTitle", p.body_markdown as body, p.legacy_created_at as "createdAt"
      from public.legacy_forum_posts p
      join public.legacy_forum_threads t on t.id = p.thread_id
      where p.author_profile_id = ${profileId}
      order by p.legacy_created_at desc nulls last
    `,
    sql<{ id: string; title: string; startsAt: Date }[]>`
      select id, title, starts_at as "startsAt"
      from public.legacy_events
      where host_profile_id = ${profileId}
      order by starts_at desc
    `,
    sql<{ id: string; title: string; kind: string; url: string | null; publishedAt: Date | null }[]>`
      select id, title, kind, external_url as url, legacy_published_at as "publishedAt"
      from public.legacy_resources
      where author_profile_id = ${profileId}
      order by legacy_published_at desc nulls last
    `,
    sql<{ id: string; name: string | null }[]>`
      select c.id,
             case when c.source_profile_id = ${profileId}
               then coalesce(nullif(tp.display_name, ''), ta.display_name)
               else coalesce(nullif(sp.display_name, ''), sa.display_name)
             end as name
      from public.connections c
      left join public.profiles sp on sp.id = c.source_profile_id
      left join public.user_archive sa on sa.id = c.source_archive_id
      left join public.profiles tp on tp.id = c.target_profile_id
      left join public.user_archive ta on ta.id = c.target_archive_id
      where (c.source_profile_id = ${profileId} or c.target_profile_id = ${profileId})
        and (c.legacy_source is not null or c.origin = 'sumapp')
      order by name
    `,
  ]);

  return {
    summary,
    threads: threads.map((t) => ({ id: t.id, title: t.title, category: t.category, date: day(t.createdAt) })),
    posts: posts.map((p) => ({ id: p.id, threadTitle: p.threadTitle, excerpt: excerpt(p.body), date: day(p.createdAt) })),
    events: events.map((e) => ({ id: e.id, title: e.title, date: day(e.startsAt)! })),
    resources: resources.map((r) => ({ id: r.id, title: r.title, kind: r.kind, url: webUrl(r.url), date: day(r.publishedAt) })),
    connections: connections.filter((c) => c.name).map((c) => ({ id: c.id, name: c.name! })),
  };
}
