import type { Db } from "~/lib/db.server";
import {
  canManageDesire,
  defaultPosition,
  validateDesireLink,
  type DesireStatus,
  type DesireWallMutation,
} from "~/lib/desire-wall";
import { memberName } from "~/lib/member-name.server";

export type DesireScope = { scope: "global" } | { scope: "circle" | "topic"; scopeRefId: string };

export type DesireNote = {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  category: string;
  color: string;
  posX: number;
  posY: number;
  status: DesireStatus;
  promotedEventId: string | null;
  votes: number;
  viewerVoted: boolean;
  commentCount: number;
  createdAt: string;
};

export type DesireLinkRow = { id: string; fromDesireId: string; toDesireId: string; createdBy: string | null };

export type DesireComment = { id: string; authorId: string; authorName: string; body: string; createdAt: string };

export type DesireDetail = {
  supporters: { id: string; name: string }[];
  comments: DesireComment[];
};

function scopeRef(scope: DesireScope): string | null {
  return scope.scope === "global" ? null : scope.scopeRefId;
}

/** How many active members have +1'd note `d`, in SQL. */
const voteCount = (sql: Db) => sql`(
  select count(*)::int from public.desire_votes v
  join public.profiles voter on voter.id = v.profile_id and voter.status = 'active'
  where v.desire_id = d.id
)`;

/**
 * Every note still on a wall (not archived) whose author is an active member, with +1 counts and
 * whether the viewer has +1'd it, plus the arrows between those notes.
 */
export async function loadDesireWall(
  sql: Db,
  viewerId: string,
  scope: DesireScope = { scope: "global" },
): Promise<{ desires: DesireNote[]; links: DesireLinkRow[] }> {
  const ref = scopeRef(scope);
  const rows = await sql<(Omit<DesireNote, "createdAt"> & { createdAt: Date })[]>`
    select d.id,
           d.author_id as "authorId",
           ${memberName(sql)} as "authorName",
           d.title, d.body, d.category, d.color,
           d.pos_x as "posX", d.pos_y as "posY",
           d.status,
           d.promoted_event_id as "promotedEventId",
           ${voteCount(sql)} as votes,
           exists(select 1 from public.desire_votes v where v.desire_id = d.id and v.profile_id = ${viewerId}) as "viewerVoted",
           (
             select count(*)::int from public.desire_comments c
             join public.profiles commenter on commenter.id = c.author_id and commenter.status = 'active'
             where c.desire_id = d.id
           ) as "commentCount",
           d.created_at as "createdAt"
    from public.desires d
    join public.profiles p on p.id = d.author_id and p.status = 'active'
    where d.scope = ${scope.scope}
      and d.scope_ref_id is not distinct from ${ref}::uuid
      and d.status <> 'archived'
    order by d.created_at
  `;
  const desires = rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
  if (!desires.length) return { desires, links: [] };

  const ids = desires.map((d) => d.id);
  const links = await sql<DesireLinkRow[]>`
    select id, from_desire_id as "fromDesireId", to_desire_id as "toDesireId", created_by as "createdBy"
    from public.desire_links
    where from_desire_id = any(${ids}::uuid[]) and to_desire_id = any(${ids}::uuid[])
  `;
  return { desires, links };
}

/** The supporters and comments shown in a note's side drawer. */
export async function loadDesireDetail(sql: Db, desireId: string): Promise<DesireDetail> {
  const supporters = await sql<{ id: string; name: string }[]>`
    select p.id, ${memberName(sql)} as name
    from public.desire_votes v
    join public.profiles p on p.id = v.profile_id and p.status = 'active'
    where v.desire_id = ${desireId}
    order by v.created_at
  `;
  const comments = await sql<(Omit<DesireComment, "createdAt"> & { createdAt: Date })[]>`
    select c.id, c.author_id as "authorId", ${memberName(sql)} as "authorName", c.body, c.created_at as "createdAt"
    from public.desire_comments c
    join public.profiles p on p.id = c.author_id and p.status = 'active'
    where c.desire_id = ${desireId}
    order by c.created_at
  `;
  return {
    supporters,
    comments: comments.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
  };
}

/** The notes a member wrote, for the Desires tab on their profile. */
export async function loadMemberDesires(sql: Db, profileId: string) {
  const rows = await sql<{ id: string; title: string; status: DesireStatus; votes: number; createdAt: Date }[]>`
    select d.id, d.title, d.status,
           ${voteCount(sql)} as votes,
           d.created_at as "createdAt"
    from public.desires d
    where d.author_id = ${profileId} and d.scope = 'global' and d.status <> 'archived'
    order by d.created_at desc
    limit 50
  `;
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

/** Open or scheduled global notes among `ids`, for an event that grows out of them. */
export async function loadPromotableDesires(sql: Db, ids: readonly string[]) {
  if (!ids.length) return [];
  return sql<{ id: string; title: string }[]>`
    select id, title from public.desires
    where id = any(${[...ids]}::uuid[]) and scope = 'global' and status in ('open', 'scheduled')
    order by created_at
  `;
}

/**
 * Marks the notes an event grew out of as scheduled, pointing at the event, and returns the
 * members to tell: each note's author and supporters.
 */
export async function promoteDesiresToEvent(sql: Db, desireIds: readonly string[], eventId: string) {
  if (!desireIds.length) return { titles: [], memberIds: [] };
  const updated = await sql<{ id: string; title: string; authorId: string | null }[]>`
    update public.desires
    set status = 'scheduled', promoted_event_id = ${eventId}, updated_at = now()
    where id = any(${[...desireIds]}::uuid[]) and scope = 'global' and status in ('open', 'scheduled')
    returning id, title, author_id as "authorId"
  `;
  const voters = await sql<{ profileId: string }[]>`
    select profile_id as "profileId" from public.desire_votes where desire_id = any(${updated.map((d) => d.id)}::uuid[])
  `;
  const memberIds = [...updated.map((d) => d.authorId), ...voters.map((v) => v.profileId)].filter((id) => id !== null);
  return { titles: updated.map((d) => d.title), memberIds: [...new Set(memberIds)] };
}

/**
 * Once an event is cancelled, points the notes it grew out of at another event still on that grew out
 * of them too or, without one, opens them again.
 */
export async function reopenDesiresOf(sql: Db, cancelledEventId: string): Promise<void> {
  await sql`
    update public.desires d
    set promoted_event_id = other.id,
        status = case when other.id is null then 'open' else 'scheduled' end,
        updated_at = now()
    from public.desires note
    left join lateral (
      select e.id from public.events e
      where note.id = any(e.origin_desire_ids) and e.status = 'scheduled'
      order by e.created_at desc
      limit 1
    ) other on true
    where d.id = note.id and note.promoted_event_id = ${cancelledEventId} and note.status = 'scheduled'
  `;
}

export type MutationResult =
  | { ok: true; message: string; desireId?: string }
  | { ok: false; status: number; error: string };

const done = (message: string, desireId?: string): MutationResult => ({ ok: true, message, desireId });
const refuse = (status: number, error: string): MutationResult => ({ ok: false, status, error });

const notFound = refuse(404, "That desire wasn't found.");

/** The note's author, if it's on the global wall and not archived. `authorId` is null once their account is deleted. */
async function findLiveNote(sql: Db, desireId: string): Promise<{ id: string; authorId: string | null } | null> {
  const [note] = await sql<{ id: string; authorId: string | null }[]>`
    select id, author_id as "authorId" from public.desires
    where id = ${desireId} and scope = 'global' and status <> 'archived'
  `;
  return note ?? null;
}

/**
 * Applies one Desire Map change for `viewer`, checking the specific note: it must be on the global
 * wall and not archived; moving, editing and archiving need its author or an Admin.
 */
export async function applyDesireWallMutation(
  sql: Db,
  viewer: { id: string; isAdmin: boolean },
  mutation: DesireWallMutation,
): Promise<MutationResult> {
  switch (mutation.intent) {
    case "create": {
      let { posX, posY } = mutation;
      if (posX === null || posY === null) {
        const [{ count }] = await sql<{ count: number }[]>`
          select count(*)::int as count from public.desires where scope = 'global' and status <> 'archived'
        `;
        ({ x: posX, y: posY } = defaultPosition(count));
      }
      const [note] = await sql<{ id: string }[]>`
        insert into public.desires (scope, author_id, title, body, category, color, pos_x, pos_y)
        values ('global', ${viewer.id}, ${mutation.title}, ${mutation.body}, ${mutation.category}, ${mutation.color}, ${posX}, ${posY})
        returning id
      `;
      return done("Your desire is on the wall.", note!.id);
    }

    case "update":
    case "move":
    case "archive": {
      const note = await findLiveNote(sql, mutation.desireId);
      if (!note) return notFound;
      if (!canManageDesire(note, viewer)) return refuse(403, "Only the note's author or an Admin can do that.");
      if (mutation.intent === "update") {
        await sql`
          update public.desires
          set title = ${mutation.title}, body = ${mutation.body}, category = ${mutation.category},
              color = ${mutation.color}, updated_at = now()
          where id = ${note.id}
        `;
        return done("Desire updated.", note.id);
      }
      if (mutation.intent === "move") {
        await sql`
          update public.desires set pos_x = ${mutation.posX}, pos_y = ${mutation.posY}, updated_at = now()
          where id = ${note.id}
        `;
        return done("Moved.", note.id);
      }
      await sql`update public.desires set status = 'archived', updated_at = now() where id = ${note.id}`;
      return done("Desire archived.");
    }

    case "vote": {
      const note = await findLiveNote(sql, mutation.desireId);
      if (!note) return notFound;
      if (!mutation.on) {
        await sql`delete from public.desire_votes where desire_id = ${note.id} and profile_id = ${viewer.id}`;
        return done("+1 removed.", note.id);
      }
      await sql`
        insert into public.desire_votes (desire_id, profile_id) values (${note.id}, ${viewer.id})
        on conflict (desire_id, profile_id) do nothing
      `;
      return done("+1 added.", note.id);
    }

    case "link": {
      const from = await findLiveNote(sql, mutation.fromDesireId);
      const to = await findLiveNote(sql, mutation.toDesireId);
      if (!from || !to) return notFound;
      const existing = await sql<{ fromDesireId: string; toDesireId: string }[]>`
        select from_desire_id as "fromDesireId", to_desire_id as "toDesireId"
        from public.desire_links
        where from_desire_id in (${from.id}, ${to.id}) and to_desire_id in (${from.id}, ${to.id})
      `;
      const valid = validateDesireLink(from.id, to.id, existing);
      if (!valid.ok) return refuse(409, valid.error);
      await sql`
        insert into public.desire_links (from_desire_id, to_desire_id, created_by)
        values (${from.id}, ${to.id}, ${viewer.id})
        on conflict do nothing
      `;
      return done("Notes linked.", from.id);
    }

    case "unlink": {
      const [link] = await sql<{ createdBy: string | null; fromAuthor: string | null; toAuthor: string | null }[]>`
        select l.created_by as "createdBy", f.author_id as "fromAuthor", t.author_id as "toAuthor"
        from public.desire_links l
        join public.desires f on f.id = l.from_desire_id
        join public.desires t on t.id = l.to_desire_id
        where l.id = ${mutation.linkId}
      `;
      if (!link) return refuse(404, "That link wasn't found.");
      if (!viewer.isAdmin && ![link.createdBy, link.fromAuthor, link.toAuthor].includes(viewer.id)) {
        return refuse(403, "Only whoever drew the link, the notes' authors or an Admin can remove it.");
      }
      await sql`delete from public.desire_links where id = ${mutation.linkId}`;
      return done("Link removed.");
    }

    case "comment": {
      const note = await findLiveNote(sql, mutation.desireId);
      if (!note) return notFound;
      await sql`
        insert into public.desire_comments (desire_id, author_id, body) values (${note.id}, ${viewer.id}, ${mutation.body})
      `;
      return done("Comment added.", note.id);
    }

    case "delete_comment": {
      const [comment] = await sql<{ authorId: string; desireId: string }[]>`
        select author_id as "authorId", desire_id as "desireId" from public.desire_comments where id = ${mutation.commentId}
      `;
      if (!comment) return refuse(404, "That comment wasn't found.");
      if (!viewer.isAdmin && comment.authorId !== viewer.id) {
        return refuse(403, "Only the comment's author or an Admin can remove it.");
      }
      await sql`delete from public.desire_comments where id = ${mutation.commentId}`;
      return done("Comment removed.", comment.desireId);
    }
  }
}
