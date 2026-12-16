import { useFetcher } from "react-router";

import { colorOf, NOTE_HEIGHT, NOTE_WIDTH, stickyScale } from "~/lib/desire-wall";
import type { DesireNote } from "~/lib/desire-wall.server";

const STATUS_BADGE: Record<string, string> = {
  scheduled: "Salon scheduled",
  circle_formed: "Circle formed",
};

/** Whether a +1 post for this note is in flight, and what it will set, for an optimistic count. */
export function useVoteState(note: DesireNote, fetcher: ReturnType<typeof useFetcher>) {
  const pending = fetcher.formData?.get("intent") === "vote" && fetcher.formData.get("desireId") === note.id;
  const voted = pending ? fetcher.formData!.get("vote") === "on" : note.viewerVoted;
  const votes = note.votes + (voted === note.viewerVoted ? 0 : voted ? 1 : -1);
  return { voted, votes };
}

export function VoteButton({ note, compact = false }: { note: DesireNote; compact?: boolean }) {
  const fetcher = useFetcher();
  const { voted, votes } = useVoteState(note, fetcher);
  return (
    <fetcher.Form method="post" onPointerDown={(e) => e.stopPropagation()}>
      <input type="hidden" name="intent" value="vote" />
      <input type="hidden" name="desireId" value={note.id} />
      <input type="hidden" name="vote" value={voted ? "off" : "on"} />
      <button
        type="submit"
        aria-pressed={voted}
        aria-label={voted ? `Remove your +1 from ${note.title}` : `+1 ${note.title}`}
        className={`cursor-pointer rounded-full border font-semibold ${compact ? "px-2 py-0.5 text-xs" : "px-3 py-1 text-sm"} ${
          voted ? "border-brand bg-brand text-white" : "border-ink/30 bg-white/70 text-ink hover:border-brand"
        }`}
      >
        +1 · {votes}
      </button>
    </fetcher.Form>
  );
}

/**
 * One note on the wall. It draws bigger as people +1 it (`stickyScale`); `position` overrides the
 * stored corner while the note is being dragged.
 */
export function StickyCard({
  note,
  position,
  selected,
  linkSource,
  draggable,
  onPointerDown,
  onActivate,
}: {
  note: DesireNote;
  position: { x: number; y: number };
  selected: boolean;
  linkSource: boolean;
  draggable: boolean;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  /** Opens the note from the keyboard. */
  onActivate: () => void;
}) {
  const scale = stickyScale(note.votes);
  const color = colorOf(note.color);
  const badge = STATUS_BADGE[note.status];
  return (
    <div
      role="button"
      tabIndex={0}
      data-desire-id={note.id}
      aria-label={`Desire: ${note.title}`}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onActivate();
        }
      }}
      className={`absolute flex select-none flex-col rounded-sm p-3 shadow-md transition-shadow ${
        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
      } ${selected ? "ring-4 ring-brand" : linkSource ? "outline-4 outline-offset-2 outline-dashed outline-brand" : ""}`}
      style={{
        left: position.x,
        top: position.y,
        width: NOTE_WIDTH * scale,
        minHeight: NOTE_HEIGHT * scale,
        background: color.fill,
        borderTop: `6px solid ${color.edge}`,
        fontSize: `${Math.round(14 * scale)}px`,
      }}
    >
      {badge && (
        <span className="mb-1 self-start rounded bg-brand-dark px-1.5 py-0.5 text-[11px] font-semibold text-white">
          {badge}
        </span>
      )}
      <p className="font-semibold leading-snug text-ink">{note.title}</p>
      <p className="mt-1 text-[0.75em] text-ink/70">{note.authorName}</p>
      <div className="mt-auto flex items-center justify-between gap-2 pt-2">
        <VoteButton note={note} compact />
        {note.commentCount > 0 && (
          <span className="text-xs text-ink/70" aria-label={`${note.commentCount} comments`}>
            💬 {note.commentCount}
          </span>
        )}
      </div>
    </div>
  );
}
