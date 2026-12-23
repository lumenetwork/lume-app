import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import { StickyCard } from "~/components/desire-wall/sticky-card";
import { FieldError } from "~/components/messages";
import { useWheel } from "~/components/use-wheel";
import {
  canManageDesire,
  clampPosition,
  curvedArrowPath,
  noteCenter,
  WALL_HEIGHT,
  WALL_WIDTH,
} from "~/lib/desire-wall";
import type { DesireLinkRow, DesireNote } from "~/lib/desire-wall.server";
import { type View, zoomAround } from "~/lib/pan-zoom";

const ZOOM = { min: 0.25, max: 2 };
/** How far a pointer must travel before a press counts as a drag rather than a click. */
const DRAG_THRESHOLD = 4;

/**
 * Follows a pressed pointer until it's let go, calling `onMove` with how far it has come. It ends as a
 * click, a drop, or `cancelled` when the browser takes the pointer over, as for a gesture of its own.
 */
function followPointer(
  event: React.PointerEvent<HTMLElement>,
  onMove: (dx: number, dy: number, dragging: boolean) => void,
  onEnd: (how: "clicked" | "dropped" | "cancelled") => void,
) {
  const element = event.currentTarget;
  const from = { x: event.clientX, y: event.clientY };
  const following = new AbortController();
  const { signal } = following;
  let dragging = false;
  element.setPointerCapture(event.pointerId);
  element.addEventListener("pointermove", (e: PointerEvent) => {
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    dragging ||= Math.abs(dx) + Math.abs(dy) > DRAG_THRESHOLD;
    onMove(dx, dy, dragging);
  }, { signal });
  const end = (how: Parameters<typeof onEnd>[0]) => {
    following.abort();
    onEnd(how);
  };
  element.addEventListener("pointerup", () => end(dragging ? "dropped" : "clicked"), { signal });
  element.addEventListener("pointercancel", () => end("cancelled"), { signal });
}

export type DesireWallCanvasProps = {
  desires: DesireNote[];
  links: DesireLinkRow[];
  viewer: { id: string; isAdmin: boolean };
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** The note an arrow is being drawn from, if any: the next note clicked becomes its target. */
  linkFromId: string | null;
  onLinkDone: () => void;
  /** Reports the canvas point at the middle of the visible area, where new notes land. */
  onViewCenterChange?: (point: { x: number; y: number }) => void;
};

/**
 * The Desire Map's pan-and-zoom canvas (DES-1..3), reused wherever a wall appears (Whiteboard
 * Mode, M10). Drag the background to pan, scroll or use the buttons to zoom, drag your own notes to
 * move them (saved when dropped), and click a note to open its drawer.
 */
export function DesireWallCanvas({
  desires,
  links,
  viewer,
  selectedId,
  onSelect,
  linkFromId,
  onLinkDone,
  onViewCenterChange,
}: DesireWallCanvasProps) {
  const container = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 0.5 });
  const [dragged, setDragged] = useState<Record<string, { x: number; y: number }>>({});
  const fetcher = useFetcher<{ error?: string }>();

  // Start centred on the middle of the wall.
  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    const k = Math.max(ZOOM.min, Math.min(0.6, el.clientWidth / WALL_WIDTH * 1.4));
    setView({ k, x: el.clientWidth / 2 - (WALL_WIDTH / 2) * k, y: el.clientHeight / 2 - (WALL_HEIGHT / 2) * k });
  }, []);

  useEffect(() => {
    const el = container.current;
    if (!el || !onViewCenterChange) return;
    onViewCenterChange({ x: (el.clientWidth / 2 - view.x) / view.k, y: (el.clientHeight / 2 - view.y) / view.k });
  }, [view, onViewCenterChange]);

  // Once the server has the new position, drop the local override.
  useEffect(() => {
    setDragged((current) => {
      const next = { ...current };
      let changed = false;
      for (const note of desires) {
        const local = next[note.id];
        if (local && local.x === note.posX && local.y === note.posY) {
          delete next[note.id];
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [desires]);

  useWheel(container, (event) => {
    const rect = container.current!.getBoundingClientRect();
    const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    setView((v) => zoomAround(v, event.deltaY < 0 ? 1.1 : 1 / 1.1, pointer, ZOOM));
  });

  /** Zooms on the middle of what's showing. */
  const zoomBy = (factor: number) => {
    const el = container.current!;
    setView((v) => zoomAround(v, factor, { x: el.clientWidth / 2, y: el.clientHeight / 2 }, ZOOM));
  };

  const startPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    followPointer(
      event,
      (dx, dy) => setView((v) => ({ ...v, x: view.x + dx, y: view.y + dy })),
      (how) => {
        if (how === "clicked") onSelect(null);
      },
    );
  };

  const startNoteDrag = (note: DesireNote, event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();

    if (linkFromId) {
      if (note.id !== linkFromId) {
        fetcher.submit({ intent: "link", fromDesireId: linkFromId, toDesireId: note.id }, { method: "post" });
      }
      onLinkDone();
      return;
    }

    const canMove = canManageDesire(note, viewer);
    const origin = dragged[note.id] ?? { x: note.posX, y: note.posY };
    let last = origin;
    followPointer(
      event,
      (dx, dy, dragging) => {
        if (!dragging || !canMove) return;
        last = clampPosition(origin.x + dx / view.k, origin.y + dy / view.k);
        setDragged((d) => ({ ...d, [note.id]: last }));
      },
      (how) => {
        if (how === "clicked") onSelect(note.id);
        else if (how === "cancelled") setDragged(({ [note.id]: _, ...others }) => others);
        else if (last.x !== note.posX || last.y !== note.posY) {
          fetcher.submit({ intent: "move", desireId: note.id, posX: String(last.x), posY: String(last.y) }, { method: "post" });
        }
      },
    );
  };

  const positioned = desires.map((note) => {
    const pos = dragged[note.id] ?? { x: note.posX, y: note.posY };
    return { note, pos, center: noteCenter({ posX: pos.x, posY: pos.y, votes: note.votes }) };
  });
  const byId = new Map(positioned.map((p) => [p.note.id, p]));

  const zoomButton = "grid h-9 w-9 cursor-pointer place-items-center border border-border-control bg-surface text-lg hover:border-accent";

  return (
    <div className="relative">
      <div
        ref={container}
        onPointerDown={startPan}
        className="relative h-[70vh] min-h-[420px] cursor-move touch-none overflow-hidden panel border border-border-subtle"
        aria-label="Desire Map canvas"
        data-testid="desire-wall-canvas"
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            width: WALL_WIDTH,
            height: WALL_HEIGHT,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
            backgroundImage: "radial-gradient(#d6d6de 1.5px, transparent 1.5px)",
            backgroundSize: "40px 40px",
          }}
        >
          <svg className="pointer-events-none absolute inset-0" width={WALL_WIDTH} height={WALL_HEIGHT} aria-hidden="true">
            <defs>
              <marker id="desire-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#542cff" />
              </marker>
            </defs>
            {links.map((link) => {
              const from = byId.get(link.fromDesireId);
              const to = byId.get(link.toDesireId);
              if (!from || !to) return null;
              const highlighted = selectedId === link.fromDesireId || selectedId === link.toDesireId;
              return (
                <path
                  key={link.id}
                  d={curvedArrowPath(from.center, to.center)}
                  fill="none"
                  stroke="#542cff"
                  strokeOpacity={highlighted ? 0.9 : 0.45}
                  strokeWidth={highlighted ? 4 : 2.5}
                  markerEnd="url(#desire-arrow)"
                />
              );
            })}
          </svg>

          {positioned.map(({ note, pos }) => (
            <StickyCard
              key={note.id}
              note={note}
              position={pos}
              selected={note.id === selectedId}
              linkSource={note.id === linkFromId}
              draggable={canManageDesire(note, viewer) && !linkFromId}
              onPointerDown={(event) => startNoteDrag(note, event)}
              onActivate={() => onSelect(note.id)}
            />
          ))}
        </div>

        {desires.length === 0 && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-ink-muted">
            No desires yet. Post the first one!
          </p>
        )}
      </div>

      <div className="absolute right-3 top-3 flex flex-col gap-2">
        <button type="button" className={zoomButton} aria-label="Zoom in" onClick={() => zoomBy(1.2)}>
          +
        </button>
        <button type="button" className={zoomButton} aria-label="Zoom out" onClick={() => zoomBy(1 / 1.2)}>
          −
        </button>
      </div>

      {linkFromId && (
        <div className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-3 bg-ink px-4 py-2 text-sm text-surface">
          Click another note to draw an arrow to it.
          <button type="button" className="cursor-pointer underline" onClick={onLinkDone}>
            Cancel
          </button>
        </div>
      )}

      <FieldError className="mt-2">{fetcher.data?.error}</FieldError>
    </div>
  );
}
