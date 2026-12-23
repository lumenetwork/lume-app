import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Link } from "react-router";

import { ExternalLink } from "~/components/external-link";

/** Closes an open popup on a click or tap outside `ref`, or on Escape, which returns focus to its button. */
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void, button: RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [ref, open, close, button]);
}

function Popup({
  label,
  wrapperClassName = "relative inline-block",
  buttonClassName,
  buttonText,
  panelClassName,
  children,
}: {
  label?: string;
  /** Leave out `relative` to position the panel against an outer element instead. */
  wrapperClassName?: string;
  buttonClassName: string;
  buttonText: React.ReactNode;
  panelClassName: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = useRef(() => setOpen(false)).current;
  useDismiss(wrapper, open, close, button);
  return (
    <div ref={wrapper} className={wrapperClassName}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={buttonClassName}
      >
        {buttonText}
      </button>
      <div id={id} hidden={!open} className={panelClassName}>
        {children(close)}
      </div>
    </div>
  );
}

/**
 * The event page's "Add to calendar" button (CAL-5): a dropdown of Google Calendar, Outlook.com
 * and an .ics download, with a "?" beside it explaining that these add a copy that won't update.
 */
export function AddToCalendar({ google, outlook, ics }: { google: string; outlook: string; ics: string }) {
  const item = "block px-4 py-2 text-sm text-ink no-underline hover:bg-surface-alt hover:text-ink";
  return (
    // The "?" panel hangs from this group's left edge, so on a narrow screen it stays on the page.
    <div className="relative flex items-center gap-2">
      <Popup
        buttonClassName="btn btn-secondary"
        buttonText={<>Add to calendar <span aria-hidden="true">▾</span></>}
        panelClassName="absolute left-0 z-20 mt-1 min-w-[16rem] border border-border-control bg-surface py-1"
      >
        {(close) => (
          <ul>
            <li><ExternalLink href={google} className={item} onClick={close}>Google Calendar</ExternalLink></li>
            <li><ExternalLink href={outlook} className={item} onClick={close}>Outlook.com</ExternalLink></li>
            <li><a href={ics} className={item} onClick={close}>Apple Calendar or other (.ics)</a></li>
          </ul>
        )}
      </Popup>
      <Popup
        label="About adding to your calendar"
        wrapperClassName="inline-block"
        buttonClassName="flex size-6 cursor-pointer items-center justify-center rounded-full border border-border-control text-xs font-semibold text-ink-muted hover:border-ink hover:text-ink"
        buttonText="?"
        panelClassName="absolute top-full left-0 z-20 mt-2 w-72 max-w-[calc(100vw-3rem)] border border-border-control bg-surface p-3 text-sm text-ink"
      >
        {() => (
          <p>
            This adds a copy that won't change if the event does. To keep your calendar up to date,
            subscribe to My Schedule from the <Link to="/calendar">Calendar</Link> page.
          </p>
        )}
      </Popup>
    </div>
  );
}
