import { useEffect, useId, useMemo, useReducer, useRef, useState } from "react";

import { MapLine, MapMark } from "~/components/network-map/map-marks";
import { useWheel } from "~/components/use-wheel";
import { DEFAULT_NETWORK_MAP_CONFIG } from "~/lib/network-map-config";
import { wheelZoomFactor } from "~/lib/network-map-geometry";
import {
  applyAmbientFloat,
  captureHomes,
  computeLayout,
  type MapEdge,
  type MapNode,
  type SimNode,
} from "~/lib/network-map-layout";
import { type View, zoomAround } from "~/lib/pan-zoom";

const WIDTH = 960;
const HEIGHT = 640;

const ZOOM = { min: 0.35, max: 3.5 };

/**
 * Interactive pan/zoom/drag-reheat force-directed inline SVG Network Map.
 * Renders members, mutually highlighted neighbors, optional muted Alumni halos (`NET-4`),
 * and optional amber Organization nodes (`NET-5`).
 */
export function NetworkSvgMap({
  nodes,
  edges,
  selectedId,
  highlightedIds,
  onSelect,
}: {
  nodes: MapNode[];
  edges: MapEdge[];
  selectedId: string | null;
  /** When non-null, non-matching nodes and their edges dim cleanly. */
  highlightedIds: Set<string> | null;
  onSelect: (id: string) => void;
}) {
  const layoutResult = useMemo(
    () => computeLayout(nodes, edges, WIDTH, HEIGHT, DEFAULT_NETWORK_MAP_CONFIG),
    [nodes, edges],
  );

  // The simulation moves the nodes in place, so each step has to ask for the new places to be drawn.
  const [, redraw] = useReducer((step: number) => step + 1, 0);
  const [transform, setTransform] = useState<View>({ x: 0, y: 0, k: 1 });

  const photoClip = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const panRef = useRef<{ from: { x: number; y: number }; view: View } | null>(null);
  const dragNodeRef = useRef<{ node: SimNode; moved: boolean } | null>(null);
  const reheatRafRef = useRef<number | null>(null);

  // Ambient sinusoidal float (respecting prefers-reduced-motion).
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      if (!dragNodeRef.current) {
        applyAmbientFloat(layoutResult.nodes, now - start);
        redraw();
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [layoutResult]);

  /**
   * A point on the screen in the SVG's own units. The drawing keeps its shape inside whatever box it's
   * given, so there can be blank space beside it, which the browser's own matrix allows for.
   */
  function toViewBox(clientX: number, clientY: number) {
    return new DOMPoint(clientX, clientY).matrixTransform(svgRef.current!.getScreenCTM()!.inverse());
  }

  /** A point on the screen as a place on the map. */
  function toMapPoint(clientX: number, clientY: number) {
    const point = toViewBox(clientX, clientY);
    return { x: (point.x - transform.x) / transform.k, y: (point.y - transform.y) / transform.k };
  }

  function stepSimulation() {
    if (reheatRafRef.current !== null) return;
    const loop = () => {
      layoutResult.simulation.tick();
      captureHomes(layoutResult.nodes);
      redraw();
      if (layoutResult.simulation.alpha() > 0.02 || dragNodeRef.current) {
        reheatRafRef.current = requestAnimationFrame(loop);
      } else {
        reheatRafRef.current = null;
      }
    };
    reheatRafRef.current = requestAnimationFrame(loop);
  }

  /** Ends a drag or a pan. Someone with connections is no longer held in place; anyone else stays where they were left. */
  function letGo() {
    const node = dragNodeRef.current?.node;
    dragNodeRef.current = null;
    panRef.current = null;
    layoutResult.simulation.alphaTarget(0);
    if (node && !node.isIsolate) {
      node.fx = null;
      node.fy = null;
    }
  }

  function zoomBy(factor: number, point = { x: WIDTH / 2, y: HEIGHT / 2 }) {
    setTransform((prev) => zoomAround(prev, factor, point, ZOOM));
  }

  useWheel(svgRef, (event) => zoomBy(wheelZoomFactor(event.deltaY), toViewBox(event.clientX, event.clientY)));

  const isHighlighted = (id: string) => !highlightedIds || highlightedIds.has(id);
  /** Lines to the selected person stand out; with no one selected, those between people the filters match. */
  function lineOpacity({ source, target }: MapEdge) {
    if (selectedId) return selectedId === source || selectedId === target ? 0.92 : 0.16;
    return isHighlighted(source) && isHighlighted(target) ? 0.65 : 0.14;
  }
  const simById = new Map(layoutResult.nodes.map((n) => [n.id, n]));

  return (
    <div className="panel relative overflow-hidden border border-border-subtle">
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5 border border-border-subtle bg-surface/95 p-1 ">
        <button
          type="button"
          onClick={() => zoomBy(1.2)}
          aria-label="Zoom in"
          className="cursor-pointer px-2 py-1 text-xs font-bold text-ink hover:bg-surface-alt"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => zoomBy(0.84)}
          aria-label="Zoom out"
          className="cursor-pointer px-2 py-1 text-xs font-bold text-ink hover:bg-surface-alt"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => setTransform({ x: 0, y: 0, k: 1 })}
          className="cursor-pointer px-2 py-1 text-xs text-ink-muted hover:bg-surface-alt hover:text-ink"
        >
          Reset
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Interactive Lume Network Map"
        className="h-[520px] w-full touch-none select-none cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          panRef.current = { from: toViewBox(e.clientX, e.clientY), view: transform };
        }}
        onPointerMove={(e) => {
          if (dragNodeRef.current) {
            const pt = toMapPoint(e.clientX, e.clientY);
            const target = dragNodeRef.current.node;
            target.fx = pt.x;
            target.fy = pt.y;
            target.x = pt.x;
            target.y = pt.y;
            target.homeX = pt.x;
            target.homeY = pt.y;
            dragNodeRef.current.moved = true;
            layoutResult.simulation.alphaTarget(0.15);
            stepSimulation();
            return;
          }
          const pan = panRef.current;
          if (!pan) return;
          const point = toViewBox(e.clientX, e.clientY);
          setTransform((prev) => ({ ...prev, x: pan.view.x + point.x - pan.from.x, y: pan.view.y + point.y - pan.from.y }));
        }}
        onPointerUp={() => {
          const pressed = dragNodeRef.current;
          letGo();
          if (pressed && !pressed.moved) onSelect(pressed.node.id);
        }}
        onPointerCancel={letGo}
      >
        <defs>
          {/* Sized to whatever it clips, so every photo shares it. */}
          <clipPath id={photoClip} clipPathUnits="objectBoundingBox">
            <circle cx={0.5} cy={0.5} r={0.5} />
          </clipPath>
        </defs>

        <g transform={`translate(${transform.x} ${transform.y}) scale(${transform.k})`}>
          {edges.map((edge) => {
            const from = simById.get(edge.source);
            const to = simById.get(edge.target);
            if (!from || !to) return null;
            return <MapLine key={`${edge.source}->${edge.target}`} edge={edge} from={from} to={to} opacity={lineOpacity(edge)} />;
          })}

          {layoutResult.nodes.map((node) => (
            <g
              key={node.id}
              transform={`translate(${node.x} ${node.y})`}
              opacity={selectedId === node.id || isHighlighted(node.id) ? 1 : 0.25}
              className="cursor-pointer"
              onPointerDown={(e) => {
                e.stopPropagation();
                // Keeps the drag going, and lets it end, outside the map too.
                svgRef.current!.setPointerCapture(e.pointerId);
                dragNodeRef.current = { node, moved: false };
              }}
            >
              <MapMark node={node} selected={selectedId === node.id} photoClip={photoClip} />
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
