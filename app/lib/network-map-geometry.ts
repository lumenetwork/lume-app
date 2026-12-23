/** How the Network Map draws its lines, and how far a turn of the wheel zooms. */
import { hashString } from "~/lib/seeded-random";

export function edgeEndpoints(
  sourceX: number,
  sourceY: number,
  sourceRadius: number,
  targetX: number,
  targetY: number,
  targetRadius: number,
) {
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const sa = Math.max(2, sourceRadius + 4);
  const ta = Math.max(2, targetRadius + 4);
  return {
    x1: sourceX + ux * sa,
    y1: sourceY + uy * sa,
    x2: targetX - ux * ta,
    y2: targetY - uy * ta,
  };
}

export function curvedPath(x1: number, y1: number, x2: number, y2: number, edgeKey: string): string {
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const sign = hashString(edgeKey) % 2 === 0 ? 1 : -1;
  const bend = len * (0.12 + (hashString(edgeKey) % 5) * 0.02) * sign;
  const cx = midX - (dy / len) * bend;
  const cy = midY + (dx / len) * bend;
  return `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
}

export function wheelZoomFactor(deltaY: number) {
  const abs = Math.abs(deltaY);
  const step = abs >= 40 ? 0.012 : 0.025 + (Math.min(abs, 80) / 80) * 0.02;
  return deltaY > 0 ? 1 - step : 1 + step;
}
