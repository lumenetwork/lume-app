import { useEffect, useId, useMemo, useRef, useState } from "react";

import { connectionStroke } from "~/lib/connections";
import {
  connectionEdgeColor,
  DEFAULT_NETWORK_MAP_CONFIG,
  NODE_RING,
} from "~/lib/network-map-config";
import { curvedPath, edgeEndpoints, wheelZoomFactor } from "~/lib/network-map-geometry";
import {
  applyAmbientFloat,
  captureHomes,
  computeLayout,
  type MapEdge,
  type MapNode,
  type SimNode,
} from "~/lib/network-map-layout";

const WIDTH = 960;
const HEIGHT = 640;

type ViewTransform = { x: number; y: number; k: number };

function initialsOf(node: MapNode): string {
  const parts = node.name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  return node.name.slice(0, 2).toUpperCase() || "?";
}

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
  const clipPrefix = useId().replace(/:/g, "");
  const layoutResult = useMemo(
    () => computeLayout(nodes, edges, WIDTH, HEIGHT, DEFAULT_NETWORK_MAP_CONFIG),
    [nodes, edges],
  );

  const [tickVersion, setTickVersion] = useState(0);
  const [transform, setTransform] = useState<ViewTransform>({ x: 0, y: 0, k: 1 });

  const svgRef = useRef<SVGSVGElement>(null);
  const panRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );
  const dragNodeRef = useRef<{ node: SimNode; moved: boolean } | null>(null);
  const reheatRafRef = useRef<number | null>(null);

  useEffect(() => {
    setTickVersion((v) => v + 1);
  }, [layoutResult]);

  // Ambient sinusoidal float (respecting prefers-reduced-motion).
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      if (!dragNodeRef.current) {
        applyAmbientFloat(layoutResult.nodes, now - start);
        setTickVersion((v) => (v + 1) % 1_000_000);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [layoutResult]);

  function toSvgPoint(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return { x: WIDTH / 2, y: HEIGHT / 2 };
    const rect = svg.getBoundingClientRect();
    const viewX = ((clientX - rect.left) / Math.max(rect.width, 1)) * WIDTH;
    const viewY = ((clientY - rect.top) / Math.max(rect.height, 1)) * HEIGHT;
    return {
      x: (viewX - transform.x) / transform.k,
      y: (viewY - transform.y) / transform.k,
    };
  }

  function stepSimulation() {
    if (reheatRafRef.current !== null) return;
    const loop = () => {
      layoutResult.simulation.tick();
      captureHomes(layoutResult.nodes);
      setTickVersion((v) => (v + 1) % 1_000_000);
      if (layoutResult.simulation.alpha() > 0.02 || dragNodeRef.current) {
        reheatRafRef.current = requestAnimationFrame(loop);
      } else {
        reheatRafRef.current = null;
      }
    };
    reheatRafRef.current = requestAnimationFrame(loop);
  }

  function zoomBy(factor: number, cx = WIDTH / 2, cy = HEIGHT / 2) {
    setTransform((prev) => {
      const nextK = Math.min(3.5, Math.max(0.35, prev.k * factor));
      const ratio = nextK / prev.k;
      return {
        k: nextK,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  }

  // Reference tickVersion so React reads freshly computed coordinates after ambient float / drag ticks.
  void tickVersion;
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
        onWheel={(e) => {
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const cx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * WIDTH;
          const cy = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * HEIGHT;
          zoomBy(wheelZoomFactor(e.deltaY), cx, cy);
        }}
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          panRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: transform.x,
            origY: transform.y,
          };
        }}
        onPointerMove={(e) => {
          if (dragNodeRef.current) {
            const pt = toSvgPoint(e.clientX, e.clientY);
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
          if (!pan || !svgRef.current) return;
          const rect = svgRef.current.getBoundingClientRect();
          const scaleX = WIDTH / Math.max(rect.width, 1);
          const scaleY = HEIGHT / Math.max(rect.height, 1);
          setTransform((prev) => ({
            ...prev,
            x: pan.origX + (e.clientX - pan.startX) * scaleX,
            y: pan.origY + (e.clientY - pan.startY) * scaleY,
          }));
        }}
        onPointerUp={() => {
          if (dragNodeRef.current) {
            const { node, moved } = dragNodeRef.current;
            dragNodeRef.current = null;
            layoutResult.simulation.alphaTarget(0);
            if (!node.isIsolate) {
              node.fx = null;
              node.fy = null;
            }
            if (!moved) onSelect(node.id);
          }
          panRef.current = null;
        }}
        onPointerCancel={() => {
          dragNodeRef.current = null;
          panRef.current = null;
        }}
      >
        <defs>
          {layoutResult.nodes.map((node) => (
            <clipPath key={node.id} id={`${clipPrefix}-${node.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`}>
              <circle cx={0} cy={0} r={Math.max(4, node.radius - 2)} />
            </clipPath>
          ))}
        </defs>

        <g transform={`translate(${transform.x} ${transform.y}) scale(${transform.k})`}>
          {edges.map((edge) => {
            const src = simById.get(edge.source);
            const tgt = simById.get(edge.target);
            if (!src || !tgt) return null;
            const pts = edgeEndpoints(src.x, src.y, src.radius, tgt.x, tgt.y, tgt.radius);
            const d = curvedPath(pts.x1, pts.y1, pts.x2, pts.y2, `${edge.source}:${edge.target}`);
            const touchesSelected = selectedId === src.id || selectedId === tgt.id;
            const matchesFilter =
              !highlightedIds || (highlightedIds.has(src.id) && highlightedIds.has(tgt.id));
            const opacity = selectedId
              ? touchesSelected
                ? 0.92
                : 0.16
              : matchesFilter
                ? 0.65
                : 0.14;

            return (
              <path
                key={`${edge.source}->${edge.target}`}
                d={d}
                fill="none"
                stroke={connectionEdgeColor(Boolean(edge.isOrgEdge), edge.weight)}
                strokeWidth={connectionStroke(edge.weight)}
                strokeOpacity={opacity}
                strokeDasharray={src.nodeKind === "alumni" || tgt.nodeKind === "alumni" ? "5 4" : undefined}
                strokeLinecap="round"
              />
            );
          })}

          {layoutResult.nodes.map((node) => {
            const isSelected = selectedId === node.id;
            const isFilteredIn = !highlightedIds || highlightedIds.has(node.id);
            const opacity = isFilteredIn || isSelected ? 1 : 0.25;
            const ringColor = isSelected
              ? NODE_RING.highlight
              : node.isMe
                ? NODE_RING.you
                : node.nodeKind === "alumni"
                  ? NODE_RING.alumni
                  : node.nodeKind === "organization"
                    ? NODE_RING.organization
                    : NODE_RING.member;
            const safeClipId = `${clipPrefix}-${node.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

            return (
              <g
                key={node.id}
                transform={`translate(${node.x} ${node.y})`}
                opacity={opacity}
                className="cursor-pointer"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragNodeRef.current = { node, moved: false };
                }}
              >
                <circle
                  r={node.radius + 3}
                  fill="#ffffff"
                  stroke={ringColor}
                  strokeWidth={isSelected ? 3.5 : node.isMe ? 3 : 2}
                  strokeDasharray={node.nodeKind === "alumni" ? "4 3" : undefined}
                />

                {node.avatarSrc ? (
                  <image
                    href={node.avatarSrc}
                    x={-(node.radius - 2)}
                    y={-(node.radius - 2)}
                    width={(node.radius - 2) * 2}
                    height={(node.radius - 2) * 2}
                    clipPath={`url(#${safeClipId})`}
                    preserveAspectRatio="xMidYMid slice"
                  />
                ) : (
                  <>
                    <circle
                      r={node.radius - 2}
                      fill={
                        node.nodeKind === "alumni"
                          ? "#e9e9ed"
                          : node.nodeKind === "organization"
                            ? "#fff27c"
                            : "#b2a9ff"
                      }
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={node.radius * 0.65}
                      fontWeight="700"
                      fill="#282731"
                    >
                      {initialsOf(node)}
                    </text>
                  </>
                )}

                <text
                  y={node.radius + 14}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={node.isMe || isSelected ? "700" : "500"}
                  fill="#282731"
                >
                  {node.name.length > 22 ? `${node.name.slice(0, 20)}…` : node.name}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
