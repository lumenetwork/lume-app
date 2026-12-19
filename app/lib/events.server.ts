import type { Db } from "~/lib/db.server";
import {
  generateFeedToken,
  withGatedMeetingUrl,
  type EventInput,
  type EventStatus,
} from "~/lib/events";

/** An event as calendar views list it. Never carries the meeting link. */
export type CalendarEvent = {
  id: string;
  title: string;
  category: string;
  startsAt: string;
  durationMinutes: number;
  timezone: string;
  locationKind: string;
  isExternalCrosspost: boolean;
  status: EventStatus;
  /** Null once the host's account is deleted. */
  hostId: string | null;
  hostName: string;
  rsvpCount: number;
  viewerRsvp: boolean;
  viewerHosts: boolean;
};

type CalendarRow = Omit<CalendarEvent, "startsAt"> & { startsAt: Date };
const toCalendarEvent = (row: CalendarRow): CalendarEvent => ({ ...row, startsAt: new Date(row.startsAt).toISOString() });

/**
 * Events overlapping `[from, to)`, or upcoming from `from` when `to` is null (List view), for the
 * calendar (CAL-1..3). `mine` keeps only events the viewer RSVP'd to or hosts (My Schedule).
 * Cancelled events stay listed, marked, so members see what changed.
 */
export async function listCalendarEvents(
  sql: Db,
  viewerId: string,
  options: { from: Date; to: Date | null; mine: boolean; limit?: number },
): Promise<CalendarEvent[]> {
  const rows = await sql<CalendarRow[]>`
    select e.id, e.title, e.category,
           e.starts_at as "startsAt",
           e.duration_minutes as "durationMinutes",
           e.time_zone as timezone,
           e.location_kind as "locationKind",
           e.is_external_crosspost as "isExternalCrosspost",
           e.status,
           e.host_id as "hostId",
           coalesce(nullif(p.display_name, ''), nullif(btrim(p.first_name || ' ' || p.last_name), ''), 'Lume member') as "hostName",
           (select count(*)::int from public.event_rsvps r where r.event_id = e.id) as "rsvpCount",
           exists(select 1 from public.event_rsvps r where r.event_id = e.id and r.profile_id = ${viewerId}) as "viewerRsvp",
           (e.host_id is not distinct from ${viewerId}::uuid
             or exists(select 1 from public.event_cohosts c where c.event_id = e.id and c.profile_id = ${viewerId})) as "viewerHosts"
    from public.events e
    -- A left join keeps events whose host's account was deleted.
    left join public.profiles p on p.id = e.host_id
    where e.starts_at + make_interval(mins => e.duration_minutes) > ${options.from}
      and (${options.to}::timestamptz is null or e.starts_at < ${options.to}::timestamptz)
      and (
        not ${options.mine}::boolean
        or e.host_id = ${viewerId}
        or exists(select 1 from public.event_rsvps r where r.event_id = e.id and r.profile_id = ${viewerId})
        or exists(select 1 from public.event_cohosts c where c.event_id = e.id and c.profile_id = ${viewerId})
      )
    order by e.starts_at, e.title
    limit ${options.limit ?? 500}
  `;
  return rows.map(toCalendarEvent);
}

export type EventRecord = {
  id: string;
  title: string;
  description: string;
  category: string;
  startsAt: Date;
  durationMinutes: number;
  timezone: string;
  locationKind: string;
  meetingUrl: string | null;
  venueText: string | null;
  isExternalCrosspost: boolean;
  externalUrl: string | null;
  circleId: string | null;
  /** Null once the host's account is deleted. */
  hostId: string | null;
  status: EventStatus;
  originDesireIds: string[];
  createdAt: Date;
  updatedAt: Date;
};

export async function getEventRecord(sql: Db, eventId: string): Promise<(EventRecord & { cohostIds: string[] }) | null> {
  const [row] = await sql<(EventRecord & { cohostIds: string[] })[]>`
    select e.id, e.title, e.description, e.category,
           e.starts_at as "startsAt",
           e.duration_minutes as "durationMinutes",
           e.time_zone as timezone,
           e.location_kind as "locationKind",
           e.meeting_url as "meetingUrl",
           e.venue_text as "venueText",
           e.is_external_crosspost as "isExternalCrosspost",
           e.external_url as "externalUrl",
           e.circle_id as "circleId",
           e.host_id as "hostId",
           e.status,
           e.origin_desire_ids as "originDesireIds",
           e.created_at as "createdAt",
           e.updated_at as "updatedAt",
           coalesce((select array_agg(c.profile_id) from public.event_cohosts c where c.event_id = e.id), '{}') as "cohostIds"
    from public.events e
    where e.id = ${eventId}
  `;
  if (!row) return null;
  return { ...row, startsAt: new Date(row.startsAt), createdAt: new Date(row.createdAt), updatedAt: new Date(row.updatedAt) };
}

export type EventPerson = { id: string; name: string };

/**
 * One event as the viewer may see it (CAL-4): the meeting link only for hosts, Admins and members
 * who RSVP'd, plus its hosts, attendees and the desires it grew out of.
 */
export async function getEventForViewer(sql: Db, eventId: string, viewer: { id: string; isAdmin: boolean }) {
  const record = await getEventRecord(sql, eventId);
  if (!record) return null;

  const people = await sql<(EventPerson & { role: "host" | "cohost" | "rsvp" })[]>`
    select p.id, coalesce(nullif(p.display_name, ''), nullif(btrim(p.first_name || ' ' || p.last_name), ''), 'Lume member') as name, 'host' as role
    from public.profiles p where p.id = ${record.hostId}
    union all
    select p.id, coalesce(nullif(p.display_name, ''), nullif(btrim(p.first_name || ' ' || p.last_name), ''), 'Lume member') as name, 'cohost' as role
    from public.event_cohosts c join public.profiles p on p.id = c.profile_id
    where c.event_id = ${eventId}
    union all
    select p.id, coalesce(nullif(p.display_name, ''), nullif(btrim(p.first_name || ' ' || p.last_name), ''), 'Lume member') as name, 'rsvp' as role
    from public.event_rsvps r join public.profiles p on p.id = r.profile_id and p.status = 'active'
    where r.event_id = ${eventId}
  `;
  const originDesires = record.originDesireIds.length
    ? await sql<{ id: string; title: string }[]>`
        select id, title from public.desires
        where id = any(${record.originDesireIds}::uuid[]) and status <> 'archived'
      `
    : [];

  const attendees = people.filter((p) => p.role === "rsvp").map(({ id, name }) => ({ id, name }));
  const hasRsvp = attendees.some((a) => a.id === viewer.id);
  const access = {
    viewerId: viewer.id,
    isAdmin: viewer.isAdmin,
    hostId: record.hostId,
    cohostIds: record.cohostIds,
    hasRsvp,
    status: record.status,
  };
  const event = withGatedMeetingUrl(record, access);

  return {
    event: {
      ...event,
      startsAt: event.startsAt.toISOString(),
      createdAt: event.createdAt.toISOString(),
      updatedAt: event.updatedAt.toISOString(),
    },
    host: people.find((p) => p.role === "host") ?? null,
    cohosts: people.filter((p) => p.role === "cohost").map(({ id, name }) => ({ id, name })),
    attendees,
    originDesires,
    access,
  };
}

export async function createEvent(sql: Db, hostId: string, input: EventInput): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into public.events (
      title, description, category, starts_at, duration_minutes, time_zone, location_kind,
      meeting_url, venue_text, is_external_crosspost, external_url, host_id, origin_desire_ids
    ) values (
      ${input.title}, ${input.description}, ${input.category}, ${input.startsAt}, ${input.durationMinutes},
      ${input.timezone}, ${input.locationKind}, ${input.meetingUrl}, ${input.venueText},
      ${input.isExternalCrosspost}, ${input.externalUrl}, ${hostId}, ${input.originDesireIds}::uuid[]
    )
    returning id
  `;
  return row!.id;
}

/** Saves an edit. Desires an event grew out of are kept: edits don't change its origin. */
export async function updateEvent(sql: Db, eventId: string, input: EventInput) {
  await sql`
    update public.events set
      title = ${input.title}, description = ${input.description}, category = ${input.category},
      starts_at = ${input.startsAt}, duration_minutes = ${input.durationMinutes}, time_zone = ${input.timezone},
      location_kind = ${input.locationKind}, meeting_url = ${input.meetingUrl}, venue_text = ${input.venueText},
      is_external_crosspost = ${input.isExternalCrosspost}, external_url = ${input.externalUrl},
      updated_at = now()
    where id = ${eventId}
  `;
}

export async function cancelEvent(sql: Db, eventId: string): Promise<boolean> {
  const rows = await sql`
    update public.events set status = 'cancelled', cancelled_at = now(), updated_at = now()
    where id = ${eventId} and status = 'scheduled'
    returning id
  `;
  return rows.length > 0;
}

/** The names of an event's host and co-hosts, host first, for emails about it. */
export async function eventHostNames(sql: Db, event: { hostId: string | null; cohostIds: string[] }): Promise<string[]> {
  const ids = [event.hostId, ...event.cohostIds].filter((id): id is string => Boolean(id));
  if (!ids.length) return [];
  const rows = await sql<{ name: string }[]>`
    select coalesce(nullif(display_name, ''), nullif(btrim(first_name || ' ' || last_name), ''), 'Lume member') as name
    from public.profiles
    where id = any(${ids}::uuid[])
    order by array_position(${ids}::uuid[], id)
  `;
  return rows.map((r) => r.name);
}

/** Members who RSVP'd to an event, for change and cancellation emails. */
export async function rsvpMemberIds(sql: Db, eventId: string): Promise<string[]> {
  const rows = await sql<{ profileId: string }[]>`
    select profile_id as "profileId" from public.event_rsvps where event_id = ${eventId}
  `;
  return rows.map((r) => r.profileId);
}

/**
 * The member's feed token, made the first time they need one. Safe to call from loads that race,
 * such as the calendar's month prefetches: the insert yields to a token another load just made.
 */
export async function getOrCreateCalendarToken(sql: Db, profileId: string): Promise<string> {
  const read = () => sql<{ token: string }[]>`
    select token from public.member_calendar_tokens where profile_id = ${profileId}
  `;
  const [existing] = await read();
  if (existing) return existing.token;
  const [made] = await sql<{ token: string }[]>`
    insert into public.member_calendar_tokens (profile_id, token)
    values (${profileId}, ${generateFeedToken()})
    on conflict (profile_id) do nothing
    returning token
  `;
  if (made) return made.token;
  // Another load made it between the two statements above; this new statement sees it.
  const [theirs] = await read();
  return theirs!.token;
}

/** Gives the member a new feed token, which stops the old one working. */
export async function resetCalendarToken(sql: Db, profileId: string): Promise<string> {
  const token = generateFeedToken();
  await sql`
    insert into public.member_calendar_tokens (profile_id, token)
    values (${profileId}, ${token})
    on conflict (profile_id) do update set token = excluded.token, rotated_at = now()
  `;
  return token;
}

/** The active member a feed token belongs to, or null: deactivated members' feeds stop working. */
export async function findFeedOwner(sql: Db, token: string): Promise<string | null> {
  const [row] = await sql<{ profileId: string }[]>`
    select t.profile_id as "profileId"
    from public.member_calendar_tokens t
    join public.profiles p on p.id = t.profile_id and p.status = 'active'
    where t.token = ${token}
  `;
  return row?.profileId ?? null;
}

export type FeedEvent = {
  id: string;
  title: string;
  description: string;
  startsAt: Date;
  durationMinutes: number;
  locationKind: string;
  venueText: string | null;
  status: EventStatus;
  updatedAt: Date;
};

/**
 * Events for a live ICS feed (CAL-6): all of Lume's from a year ago onward, or the member's own
 * schedule with no start date. Calendar apps delete subscribed events that leave the feed, so the
 * window sets how much history subscribers keep. Past the limit the oldest events drop first.
 * Never selects the meeting link; the feed links to each event's page instead.
 */
export async function listFeedEvents(sql: Db, options: { profileId: string; mine: boolean }): Promise<FeedEvent[]> {
  const rows = await sql<FeedEvent[]>`
    select e.id, e.title, e.description,
           e.starts_at as "startsAt",
           e.duration_minutes as "durationMinutes",
           e.location_kind as "locationKind",
           e.venue_text as "venueText",
           e.status,
           e.updated_at as "updatedAt"
    from public.events e
    where (${options.mine}::boolean and (
        e.host_id = ${options.profileId}
        or exists(select 1 from public.event_rsvps r where r.event_id = e.id and r.profile_id = ${options.profileId})
        or exists(select 1 from public.event_cohosts c where c.event_id = e.id and c.profile_id = ${options.profileId})
      ))
      or (not ${options.mine}::boolean and e.starts_at > now() - interval '1 year')
    order by e.starts_at desc
    limit 1000
  `;
  return rows.map((r) => ({ ...r, startsAt: new Date(r.startsAt), updatedAt: new Date(r.updatedAt) }));
}
