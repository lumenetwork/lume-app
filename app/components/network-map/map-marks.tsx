/** What the Network Map draws: a circle for each person or organization, and a line for each connection. */
import { memo } from "react";

import { connectionStroke } from "~/lib/connections";
import { initialsOf } from "~/lib/initials";
import { connectionEdgeColor, NODE_FILL, NODE_RING } from "~/lib/network-map-config";
import { curvedPath, edgeEndpoints } from "~/lib/network-map-geometry";
import type { MapEdge, SimNode } from "~/lib/network-map-layout";

export function MapLine({ edge, from, to, opacity }: { edge: MapEdge; from: SimNode; to: SimNode; opacity: number }) {
  const { x1, y1, x2, y2 } = edgeEndpoints(from.x, from.y, from.radius, to.x, to.y, to.radius);
  const alumni = from.nodeKind === "alumni" || to.nodeKind === "alumni";
  return (
    <path
      d={curvedPath(x1, y1, x2, y2, `${edge.source}:${edge.target}`)}
      fill="none"
      stroke={connectionEdgeColor(Boolean(edge.isOrgEdge), edge.weight)}
      strokeWidth={connectionStroke(edge.weight)}
      strokeOpacity={opacity}
      strokeDasharray={alumni ? "5 4" : undefined}
      strokeLinecap="round"
    />
  );
}

/** A node drawn around its own centre: its photo or initials in a ring, with its name below. `photoClip` is the ID of a round clip path. */
export const MapMark = memo(function MapMark({ node, selected, photoClip }: { node: SimNode; selected: boolean; photoClip: string }) {
  const inner = node.radius - 2;
  const ring = selected ? NODE_RING.highlight : node.isMe ? NODE_RING.you : NODE_RING[node.nodeKind];
  return (
    <>
      <circle
        r={node.radius + 3}
        fill="#ffffff"
        stroke={ring}
        strokeWidth={selected ? 3.5 : node.isMe ? 3 : 2}
        strokeDasharray={node.nodeKind === "alumni" ? "4 3" : undefined}
      />
      {node.avatarSrc ? (
        <image
          href={node.avatarSrc}
          x={-inner}
          y={-inner}
          width={inner * 2}
          height={inner * 2}
          clipPath={`url(#${photoClip})`}
          preserveAspectRatio="xMidYMid slice"
        />
      ) : (
        <>
          <circle r={inner} fill={NODE_FILL[node.nodeKind]} />
          <text textAnchor="middle" dominantBaseline="central" fontSize={node.radius * 0.65} fontWeight="700" fill="#282731">
            {initialsOf(node.name)}
          </text>
        </>
      )}
      <text
        y={node.radius + 14}
        textAnchor="middle"
        fontSize="11"
        fontWeight={node.isMe || selected ? "700" : "500"}
        fill="#282731"
      >
        {node.name.length > 22 ? `${node.name.slice(0, 20)}…` : node.name}
      </text>
    </>
  );
});
