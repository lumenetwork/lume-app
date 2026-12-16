import { useEffect, useRef, useState } from "react";

/**
 * Fades its content in, rising slightly, the first time it scrolls into view. The content is hidden
 * only once this has mounted, so it shows without JavaScript. Stagger a group with `index`: each
 * step waits 80ms more. Don't wrap anything above the fold.
 */
export function Reveal({
  children,
  index = 0,
  className = "",
  as: Tag = "div",
}: {
  children: React.ReactNode;
  index?: number;
  className?: string;
  as?: "div" | "li" | "section";
}) {
  const ref = useRef<HTMLElement>(null);
  const [state, setState] = useState<"static" | "waiting" | "visible">("static");

  useEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window)) return;
    setState("waiting");
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setState("visible");
          observer.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as React.Ref<never>}
      style={{ "--reveal-delay": `${index * 80}ms` } as React.CSSProperties}
      className={[state === "static" ? "" : "reveal-ready", state === "visible" ? "is-visible" : "", className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </Tag>
  );
}
