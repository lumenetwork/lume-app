/**
 * The brand's decorative shapes: arches and bowls from the wordmark's curves, discs from the brand
 * guide's circular swatches, and square blocks, on a 48px grid in flat brand colours. They're hidden
 * from screen readers, and sit beside text, never under it.
 */

const arch = (x: number, bottom: number, width: number, height: number) =>
  `M${x} ${bottom} V${bottom - height + width / 2} A${width / 2} ${width / 2} 0 0 1 ${x + width} ${bottom - height + width / 2} V${bottom} Z`;

const bowl = (x: number, top: number, width: number, height: number) =>
  `M${x} ${top} H${x + width} V${top + height - width / 2} A${width / 2} ${width / 2} 0 0 1 ${x} ${top + height - width / 2} Z`;

/** The home page's hero group: a purple slab with lilac arches, a lilac block with a bowl hanging
 * from it, and one yellow disc. It drifts slowly unless the visitor asks for reduced motion. */
export function HeroShapes({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 480 480" aria-hidden focusable="false" className={className}>
      <g className="shape-drift">
        <rect x={0} y={96} width={192} height={384} className="fill-lume-dark-purple" />
        <path d={arch(0, 480, 96, 144)} className="fill-lume-light-purple" />
        <path d={arch(96, 480, 96, 144)} className="fill-lume-light-purple" />
        <rect x={192} y={0} width={192} height={192} className="fill-lume-light-purple" />
        <path d={bowl(240, 0, 96, 96)} className="fill-lume-dark-purple" />
        <rect x={384} y={192} width={96} height={96} className="fill-lume-dark-purple" />
        <circle cx={336} cy={384} r={48} className="fill-lume-yellow" />
      </g>
    </svg>
  );
}

/** A small group for the join invitation: twin arches, like the logo's "m", and a yellow disc. */
export function InviteShapes({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 288 192" aria-hidden focusable="false" className={className}>
      <path d={arch(0, 192, 96, 192)} className="fill-lume-dark-purple" />
      <path d={arch(96, 192, 96, 192)} className="fill-lume-dark-purple" />
      <circle cx={240} cy={144} r={48} className="fill-lume-yellow" />
    </svg>
  );
}

/** One shape as a small mark for a card: an arch, a bowl or a disc, in the accent colour. */
export function ShapeMark({ kind, className = "" }: { kind: "arch" | "bowl" | "disc"; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={48} height={48} aria-hidden focusable="false" className={`fill-accent ${className}`}>
      {kind === "arch" && <path d={arch(0, 48, 48, 48)} />}
      {kind === "bowl" && <path d={bowl(0, 0, 48, 48)} />}
      {kind === "disc" && <circle cx={24} cy={24} r={24} />}
    </svg>
  );
}
