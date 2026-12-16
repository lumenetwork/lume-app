import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import { StickyCard } from "~/components/desire-wall/sticky-card";
import {
  canManageDesire,
  clampPosition,
  curvedArrowPath,
  noteCenter,
  WALL_HEIGHT,
  WALL_WIDTH,
} from "~/lib/desire-wall";
import type { DesireLinkRow, DesireNote } from "~/lib/desire-wall.server";

type View = { x: number; y: number; k: number };

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2;
/** How far a pointer must travel before a press on a note counts as a drag rather than a click. */
const DRAG_THRESHOLD = 4;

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
 * The Desire Wall's pan-and-zoom canvas (DES-1..3), reused wherever a wall appears (Whiteboard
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
  const fetcher = useFetcher();

  // Start centred on the middle of the wall.
  useLayoutEffect(() => {
    const el = container.current;
    if (!el) return;
    const k = Math.max(MIN_ZOOM, Math.min(0.6, el.clientWidth / WALL_WIDTH * 1.4));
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

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setView((v) => {
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.k * factor));
      const ratio = k / v.k;
      return { k, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio };
    });
  }, []);

  // React's onWheel is passive, so it can't stop the page scrolling.
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(event.deltaY < 0 ? 1.1 : 1 / 1.1, event.clientX - rect.left, event.clientY - rect.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const startPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const start = { px: event.clientX, py: event.clientY, x: view.x, y: view.y };
    let moved = false;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - start.px;
      const dy = e.clientY - start.py;
      if (Math.abs(dx) + Math.abs(dy) > DRAG_THRESHOLD) moved = true;
      setView((v) => ({ ...v, x: start.x + dx, y: start.y + dy }));
    };
    const onUp = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      if (!moved) onSelect(null);
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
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
    const start = { px: event.clientX, py: event.clientY };
    let last = origin;
    let moved = false;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - start.px;
      const dy = e.clientY - start.py;
      if (!moved && Math.abs(dx) + Math.abs(dy) <= DRAG_THRESHOLD) return;
      moved = true;
      if (!canMove) return;
      last = clampPosition(origin.x + dx / view.k, origin.y + dy / view.k);
      setDragged((d) => ({ ...d, [note.id]: last }));
    };
    const onUp = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      if (!moved) {
        onSelect(note.id);
      } else if (canMove && (last.x !== note.posX || last.y !== note.posY)) {
        fetcher.submit({ intent: "move", desireId: note.id, posX: String(last.x), posY: String(last.y) }, { method: "post" });
      }
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
  };

  const positioned = desires.map((note) => {
    const pos = dragged[note.id] ?? { x: note.posX, y: note.posY };
    return { note, pos, center: noteCenter({ posX: pos.x, posY: pos.y, votes: note.votes }) };
  });
  const byId = new Map(positioned.map((p) => [p.note.id, p]));

  const zoomButton = "grid h-9 w-9 cursor-pointer place-items-center rounded border border-[#ccc] bg-white text-lg hover:border-brand";

  return (
    <div className="relative">
      <div
        ref={container}
        onPointerDown={startPan}
        className="relative h-[70vh] min-h-[420px] cursor-move touch-none overflow-hidden rounded-md border border-[#e3e3e3] bg-[#fbfaf5]"
        aria-label="Desire Wall canvas"
        data-testid="desire-wall-canvas"
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{
            width: WALL_WIDTH,
            height: WALL_HEIGHT,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
            backgroundImage: "radial-gradient(#d9d6c8 1.5px, transparent 1.5px)",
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
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-muted">
            No desires yet. Post the first one!
          </p>
        )}
      </div>

      <div className="absolute right-3 top-3 flex flex-col gap-2">
        <button type="button" className={zoomButton} aria-label="Zoom in" onClick={() => zoomAt(1.2, (container.current?.clientWidth ?? 0) / 2, (container.current?.clientHeight ?? 0) / 2)}>
          +
        </button>
        <button type="button" className={zoomButton} aria-label="Zoom out" onClick={() => zoomAt(1 / 1.2, (container.current?.clientWidth ?? 0) / 2, (container.current?.clientHeight ?? 0) / 2)}>
          −
        </button>
      </div>

      {linkFromId && (
        <div className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-3 rounded bg-brand-dark px-4 py-2 text-sm text-white shadow">
          Click another note to draw an arrow to it.
          <button type="button" className="cursor-pointer underline" onClick={onLinkDone}>
            Cancel
          </button>
        </div>
      )}

      {fetcher.data && typeof fetcher.data === "object" && "error" in fetcher.data && fetcher.data.error ? (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {String(fetcher.data.error)}
        </p>
      ) : null}
    </div>
  );
}
