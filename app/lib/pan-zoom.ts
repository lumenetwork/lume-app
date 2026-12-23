/** Where a pannable, zoomable map is: everything on it is scaled by `k`, then moved by `x` and `y`. */
export type View = { x: number; y: number; k: number };

type Point = { x: number; y: number };

/** The view zoomed by `factor`, within `limits`, with whatever is at `point` on the screen staying there. */
export function zoomAround(view: View, factor: number, point: Point, limits: { min: number; max: number }): View {
  const k = Math.min(limits.max, Math.max(limits.min, view.k * factor));
  const ratio = k / view.k;
  return { k, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio };
}
