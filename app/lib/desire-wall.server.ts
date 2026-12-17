import type { Db } from "~/lib/db.server";
import {
  canManageDesire,
  defaultPosition,
  validateDesireLink,
  type DesireStatus,
  type DesireWallMutation,
} from "~/lib/desire-wall";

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
           coalesce(nullif(p.display_name, ''), nullif(btrim(p.first_name || ' ' || p.last_name), ''), 'Lume member') as "authorName",
           d.title, d.body, d.category, d.color,
           d.pos_x as "posX", d.pos_y as "posY",
           d.status,
           d.promoted_event_id as "promotedEventId",
           (select count(*)::int from public.desire_votes v where v.desire_id = d.id) as votes,
           exists(select 1 from public.desire_votes v where v.desire_id = d.id and v.profile_id = ${viewerId}) as "viewerVoted",
           (select count(*)::int from public.desire_comments c where c.desire_id = d.id) as "commentCount",
           d.created_at as "createdAt"
    from public.desires d
    join public.profiles p on p.id = d.author_id and p.status = 'active'
    where d.scope = ${scope.scope}
      and d.scope_ref_id is not distinct from ${ref}::uuid
      and d.status <> 'archived'
    order by d.created_at
  `;
  const desires = rows.map((row) => ({ ...row, createdAt: new Date(row.createdAt).toISOString() }));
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
    select p.id, coalesce(nullif(p.display_name, ''), nullif(btrim(p.first_name || ' ' || p.last_name), ''), 'Lume member') as name
    from public.desire_votes v
    join public.profiles p on p.id = v.profile_id and p.status = 'active'
    where v.desire_id = ${desireId}
    order by v.created_at
  `;
  const comments = await sql<(Omit<DesireComment, "createdAt"> & { createdAt: Date })[]>`
    select c.id, c.author_id as "authorId", coalesce(nullif(p.display_name, ''), nullif(btrim(p.first_name || ' ' || p.last_name), ''), 'Lume member') as "authorName", c.body, c.created_at as "createdAt"
    from public.desire_comments c
    join public.profiles p on p.id = c.author_id and p.status = 'active'
    where c.desire_id = ${desireId}
    order by c.created_at
  `;
  return {
    supporters,
    comments: comments.map((c) => ({ ...c, createdAt: new Date(c.createdAt).toISOString() })),
  };
}

/** The notes a member wrote, for the Desires tab on their profile. */
export async function loadMemberDesires(sql: Db, profileId: string) {
  const rows = await sql<{ id: string; title: string; status: DesireStatus; votes: number; createdAt: Date }[]>`
    select d.id, d.title, d.status,
           (select count(*)::int from public.desire_votes v where v.desire_id = d.id) as votes,
           d.created_at as "createdAt"
    from public.desires d
    where d.author_id = ${profileId} and d.scope = 'global' and d.status <> 'archived'
    order by d.created_at desc
    limit 50
  `;
  return rows.map((row) => ({ ...row, createdAt: new Date(row.createdAt).toISOString() }));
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
  if (!desireIds.length) return { desireIds: [] as string[], titles: [] as string[], memberIds: [] as string[] };
  const updated = await sql<{ id: string; title: string; authorId: string | null }[]>`
    update public.desires
    set status = 'scheduled', promoted_event_id = ${eventId}, updated_at = now()
    where id = any(${[...desireIds]}::uuid[]) and scope = 'global' and status in ('open', 'scheduled')
    returning id, title, author_id as "authorId"
  `;
  if (!updated.length) return { desireIds: [], titles: [], memberIds: [] };
  const ids = updated.map((d) => d.id);
  const voters = await sql<{ profileId: string }[]>`
    select distinct profile_id as "profileId" from public.desire_votes where desire_id = any(${ids}::uuid[])
  `;
  return {
    desireIds: ids,
    titles: updated.map((d) => d.title),
    memberIds: [
      ...new Set([
        ...updated.flatMap((d) => (d.authorId ? [d.authorId] : [])),
        ...voters.map((v) => v.profileId),
      ]),
    ],
  };
}

/** `authorId` is null once the author's account is deleted. */
type WallRow = { id: string; authorId: string | null; scope: string; status: DesireStatus };

async function findDesire(sql: Db, desireId: string): Promise<WallRow | null> {
  const [row] = await sql<WallRow[]>`
    select id, author_id as "authorId", scope, status from public.desires where id = ${desireId}
  `;
  return row ?? null;
}

export type MutationResult =
  | { ok: true; message: string; desireId?: string }
  | { ok: false; status: number; error: string };

const notFound: MutationResult = { ok: false, status: 404, error: "That desire wasn't found." };
const forbidden: MutationResult = { ok: false, status: 403, error: "Only the note's author or an Admin can do that." };

/**
 * Applies one Desire Wall change for `viewer`, checking the specific note: it must be on the global
 * wall and not archived; moving, editing and archiving need its author or an Admin.
 */
export async function applyDesireWallMutation(
  sql: Db,
  viewer: { id: string; isAdmin: boolean },
  mutation: DesireWallMutation,
): Promise<MutationResult> {
  const live = async (desireId: string) => {
    const row = await findDesire(sql, desireId);
    return row && row.scope === "global" && row.status !== "archived" ? row : null;
  };

  switch (mutation.intent) {
    case "create": {
      let { posX, posY } = mutation;
      if (posX === null || posY === null) {
        const [{ count }] = await sql<{ count: number }[]>`
          select count(*)::int as count from public.desires where scope = 'global' and status <> 'archived'
        `;
        ({ x: posX, y: posY } = defaultPosition(count));
      }
      const [row] = await sql<{ id: string }[]>`
        insert into public.desires (scope, author_id, title, body, category, color, pos_x, pos_y)
        values ('global', ${viewer.id}, ${mutation.title}, ${mutation.body}, ${mutation.category}, ${mutation.color}, ${posX}, ${posY})
        returning id
      `;
      return { ok: true, message: "Your desire is on the wall.", desireId: row!.id };
    }
    case "update": {
      const row = await live(mutation.desireId);
      if (!row) return notFound;
      if (!canManageDesire(row, viewer)) return forbidden;
      await sql`
        update public.desires
        set title = ${mutation.title}, body = ${mutation.body}, category = ${mutation.category},
            color = ${mutation.color}, updated_at = now()
        where id = ${row.id}
      `;
      return { ok: true, message: "Desire updated.", desireId: row.id };
    }
    case "move": {
      const row = await live(mutation.desireId);
      if (!row) return notFound;
      if (!canManageDesire(row, viewer)) return forbidden;
      await sql`
        update public.desires set pos_x = ${mutation.posX}, pos_y = ${mutation.posY}, updated_at = now()
        where id = ${row.id}
      `;
      return { ok: true, message: "Moved.", desireId: row.id };
    }
    case "vote": {
      const row = await live(mutation.desireId);
      if (!row) return notFound;
      if (mutation.on) {
        await sql`
          insert into public.desire_votes (desire_id, profile_id) values (${row.id}, ${viewer.id})
          on conflict (desire_id, profile_id) do nothing
        `;
      } else {
        await sql`delete from public.desire_votes where desire_id = ${row.id} and profile_id = ${viewer.id}`;
      }
      return { ok: true, message: mutation.on ? "+1 added." : "+1 removed.", desireId: row.id };
    }
    case "link": {
      const [from, to] = await Promise.all([live(mutation.fromDesireId), live(mutation.toDesireId)]);
      if (!from || !to) return notFound;
      const existing = await sql<{ fromDesireId: string; toDesireId: string }[]>`
        select from_desire_id as "fromDesireId", to_desire_id as "toDesireId"
        from public.desire_links
        where from_desire_id in (${from.id}, ${to.id}) and to_desire_id in (${from.id}, ${to.id})
      `;
      const valid = validateDesireLink(from.id, to.id, existing);
      if (!valid.ok) return { ok: false, status: 409, error: valid.error };
      await sql`
        insert into public.desire_links (from_desire_id, to_desire_id, created_by)
        values (${from.id}, ${to.id}, ${viewer.id})
        on conflict do nothing
      `;
      return { ok: true, message: "Notes linked.", desireId: from.id };
    }
    case "unlink": {
      const [link] = await sql<{ id: string; createdBy: string | null; fromAuthor: string | null; toAuthor: string | null }[]>`
        select l.id, l.created_by as "createdBy", f.author_id as "fromAuthor", t.author_id as "toAuthor"
        from public.desire_links l
        join public.desires f on f.id = l.from_desire_id
        join public.desires t on t.id = l.to_desire_id
        where l.id = ${mutation.linkId}
      `;
      if (!link) return { ok: false, status: 404, error: "That link wasn't found." };
      const allowed = viewer.isAdmin || [link.createdBy, link.fromAuthor, link.toAuthor].includes(viewer.id);
      if (!allowed) return { ok: false, status: 403, error: "Only whoever drew the link, the notes' authors or an Admin can remove it." };
      await sql`delete from public.desire_links where id = ${link.id}`;
      return { ok: true, message: "Link removed." };
    }
    case "comment": {
      const row = await live(mutation.desireId);
      if (!row) return notFound;
      await sql`
        insert into public.desire_comments (desire_id, author_id, body) values (${row.id}, ${viewer.id}, ${mutation.body})
      `;
      return { ok: true, message: "Comment added.", desireId: row.id };
    }
    case "delete_comment": {
      const [comment] = await sql<{ id: string; authorId: string; desireId: string }[]>`
        select id, author_id as "authorId", desire_id as "desireId" from public.desire_comments where id = ${mutation.commentId}
      `;
      if (!comment) return { ok: false, status: 404, error: "That comment wasn't found." };
      if (!viewer.isAdmin && comment.authorId !== viewer.id) {
        return { ok: false, status: 403, error: "Only the comment's author or an Admin can remove it." };
      }
      await sql`delete from public.desire_comments where id = ${comment.id}`;
      return { ok: true, message: "Comment removed.", desireId: comment.desireId };
    }
    case "archive": {
      const row = await live(mutation.desireId);
      if (!row) return notFound;
      if (!canManageDesire(row, viewer)) return forbidden;
      await sql`update public.desires set status = 'archived', updated_at = now() where id = ${row.id}`;
      return { ok: true, message: "Desire archived." };
    }
  }
}
