import { type RefObject, useEffect, useEffectEvent } from "react";

/**
 * Calls `onWheel` for each turn of the wheel over an element, in place of scrolling the page. React's
 * own `onWheel` prop can't stop the scrolling: it listens passively.
 */
export function useWheel(element: RefObject<Element | null>, onWheel: (event: WheelEvent) => void) {
  const turn = useEffectEvent((event: Event) => {
    event.preventDefault();
    onWheel(event as WheelEvent);
  });
  useEffect(() => {
    const target = element.current;
    if (!target) return;
    const listener = (event: Event) => turn(event);
    target.addEventListener("wheel", listener, { passive: false });
    return () => target.removeEventListener("wheel", listener);
  }, [element]);
}
