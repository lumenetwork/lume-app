import { useEffect, useRef, useState } from "react";
import { Link, useFetcher } from "react-router";

import { VoteButton } from "~/components/desire-wall/sticky-card";
import { canManageDesire, DESIRE_CATEGORIES, DESIRE_COLORS } from "~/lib/desire-wall";
import type { DesireDetail, DesireLinkRow, DesireNote } from "~/lib/desire-wall.server";

const label = "block text-sm font-medium text-ink";
const input = "mt-1 w-full rounded border border-[#ccc] px-3 py-2 text-sm";
const primary = "cursor-pointer rounded bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60";
const secondary = "cursor-pointer rounded border border-[#ccc] px-3 py-1.5 text-sm text-ink hover:border-brand";

/** Title, details, category and colour fields, shared by the new-note and edit forms. */
export function DesireFields({ note }: { note?: Pick<DesireNote, "title" | "body" | "category" | "color"> }) {
  return (
    <>
      <label className={label}>
        Title
        <input name="title" required maxLength={120} defaultValue={note?.title} className={input} placeholder="I wish we had…" />
      </label>
      <label className={label}>
        Details <span className="font-normal text-muted">(optional)</span>
        <textarea name="body" rows={4} maxLength={4000} defaultValue={note?.body} className={input} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          Category
          <select name="category" defaultValue={note?.category ?? "general"} className={input}>
            {DESIRE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend className={label}>Colour</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DESIRE_COLORS.map((c) => (
              <label key={c.value} className="cursor-pointer" title={c.label}>
                <input type="radio" name="color" value={c.value} defaultChecked={(note?.color ?? "yellow") === c.value} className="peer sr-only" />
                <span
                  className="block h-7 w-7 rounded-sm border-2 border-transparent peer-checked:border-ink peer-focus-visible:outline-2 peer-focus-visible:outline-brand"
                  style={{ background: c.fill }}
                  aria-hidden="true"
                />
                <span className="sr-only">{c.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </>
  );
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/**
 * The side drawer for one note (DES-4..5): details, supporters, linked notes, comments, and the
 * ways to act on it — +1, link, schedule a Salon or event from it, and (for its author or an
 * Admin) edit or archive it.
 */
export function DesireDetailDrawer({
  note,
  detail,
  desires,
  links,
  viewer,
  onClose,
  onStartLink,
}: {
  note: DesireNote;
  detail: DesireDetail;
  desires: DesireNote[];
  links: DesireLinkRow[];
  viewer: { id: string; isAdmin: boolean };
  onClose: () => void;
  onStartLink: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const commentFetcher = useFetcher<{ error?: string; status?: string }>();
  const editFetcher = useFetcher<{ error?: string; status?: string }>();
  const actionFetcher = useFetcher<{ error?: string; status?: string }>();
  const commentForm = useRef<HTMLFormElement>(null);
  const canManage = canManageDesire(note, viewer);

  useEffect(() => setEditing(false), [note.id]);
  useEffect(() => {
    if (commentFetcher.state === "idle" && commentFetcher.data?.status) commentForm.current?.reset();
  }, [commentFetcher.state, commentFetcher.data]);
  useEffect(() => {
    if (editFetcher.state === "idle" && editFetcher.data?.status) setEditing(false);
  }, [editFetcher.state, editFetcher.data]);

  const titleOf = new Map(desires.map((d) => [d.id, d.title]));
  const related = links
    .filter((l) => l.fromDesireId === note.id || l.toDesireId === note.id)
    .map((l) => ({ link: l, otherId: l.fromDesireId === note.id ? l.toDesireId : l.fromDesireId, outgoing: l.fromDesireId === note.id }));
  const scheduleIds = [note.id, ...related.map((r) => r.otherId)];
  const category = DESIRE_CATEGORIES.find((c) => c.value === note.category)?.label ?? note.category;

  return (
    <aside
      aria-label="Desire details"
      className="w-full shrink-0 space-y-5 rounded-md border border-[#e3e3e3] bg-white p-5 lg:w-[360px]"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">{category}</p>
          <h2 className="text-heading-3 font-medium text-brand-dark">{note.title}</h2>
          <p className="text-sm text-muted">
            Posted by <Link to={`/members/${note.authorId}`}>{note.authorName}</Link> · {formatDate(note.createdAt)}
          </p>
        </div>
        <button type="button" onClick={onClose} className="cursor-pointer px-2 text-2xl leading-none text-muted" aria-label="Close details">
          ×
        </button>
      </div>

      {editing ? (
        <editFetcher.Form method="post" className="space-y-3">
          <input type="hidden" name="intent" value="update" />
          <input type="hidden" name="desireId" value={note.id} />
          <DesireFields note={note} />
          {editFetcher.data?.error && <p role="alert" className="text-sm text-red-700">{editFetcher.data.error}</p>}
          <div className="flex gap-2">
            <button type="submit" className={primary} disabled={editFetcher.state !== "idle"}>Save</button>
            <button type="button" className={secondary} onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </editFetcher.Form>
      ) : (
        note.body && <p className="whitespace-pre-wrap text-sm text-ink">{note.body}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <VoteButton note={note} />
        <button type="button" className={secondary} onClick={onStartLink}>Link to another note</button>
        {canManage && !editing && (
          <button type="button" className={secondary} onClick={() => setEditing(true)}>Edit</button>
        )}
      </div>

      <section className="space-y-2 rounded border border-brand/20 bg-brand/5 p-3">
        <h3 className="text-sm font-semibold text-brand-dark">Make it happen</h3>
        {note.promotedEventId ? (
          <p className="text-sm">
            A gathering is scheduled: <Link to={`/events/${note.promotedEventId}`}>see the event</Link>.
          </p>
        ) : (
          <p className="text-sm text-ink">Host a Salon or event for this desire. Everyone who +1'd it hears about it.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Link to={`/events/new?desires=${scheduleIds.join(",")}`} className={`${primary} no-underline`}>
            Schedule a Salon / Event
          </Link>
          <button type="button" className={secondary} disabled title="Circles arrive in the next phase">
            Start a Circle (soon)
          </button>
        </div>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-ink">Supporters ({detail.supporters.length})</h3>
        {detail.supporters.length ? (
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm">
            {detail.supporters.map((s) => (
              <li key={s.id}><Link to={`/members/${s.id}`}>{s.name}</Link></li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">No +1s yet.</p>
        )}
      </section>

      {related.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-ink">Linked notes</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {related.map(({ link, otherId, outgoing }) => (
              <li key={link.id} className="flex items-center justify-between gap-2">
                <span>{outgoing ? "→" : "←"} {titleOf.get(otherId) ?? "A note"}</span>
                <actionFetcher.Form method="post">
                  <input type="hidden" name="intent" value="unlink" />
                  <input type="hidden" name="linkId" value={link.id} />
                  <button type="submit" className="cursor-pointer text-xs text-muted underline hover:text-red-700">Remove</button>
                </actionFetcher.Form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-ink">Comments ({detail.comments.length})</h3>
        <ul className="space-y-3">
          {detail.comments.map((c) => (
            <li key={c.id} className="rounded bg-mist/60 p-2.5 text-sm">
              <div className="flex items-center justify-between gap-2 text-xs text-muted">
                <span><Link to={`/members/${c.authorId}`}>{c.authorName}</Link> · {formatDate(c.createdAt)}</span>
                {(viewer.isAdmin || c.authorId === viewer.id) && (
                  <actionFetcher.Form method="post">
                    <input type="hidden" name="intent" value="delete_comment" />
                    <input type="hidden" name="commentId" value={c.id} />
                    <button type="submit" className="cursor-pointer underline hover:text-red-700">Delete</button>
                  </actionFetcher.Form>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-ink">{c.body}</p>
            </li>
          ))}
        </ul>
        <commentFetcher.Form method="post" ref={commentForm} className="space-y-2">
          <input type="hidden" name="intent" value="comment" />
          <input type="hidden" name="desireId" value={note.id} />
          <label className="sr-only" htmlFor="desire-comment">Add a comment</label>
          <textarea id="desire-comment" name="body" rows={2} maxLength={2000} required className={input} placeholder="Add a comment…" />
          {commentFetcher.data?.error && <p role="alert" className="text-sm text-red-700">{commentFetcher.data.error}</p>}
          <button type="submit" className={primary} disabled={commentFetcher.state !== "idle"}>Comment</button>
        </commentFetcher.Form>
      </section>

      {canManage && (
        <actionFetcher.Form
          method="post"
          onSubmit={(event) => {
            if (!confirm("Archive this desire? It leaves the wall.")) event.preventDefault();
          }}
        >
          <input type="hidden" name="intent" value="archive" />
          <input type="hidden" name="desireId" value={note.id} />
          <button type="submit" className="cursor-pointer text-sm text-muted underline hover:text-red-700">Archive this desire</button>
        </actionFetcher.Form>
      )}
      {actionFetcher.data?.error && <p role="alert" className="text-sm text-red-700">{actionFetcher.data.error}</p>}
    </aside>
  );
}
