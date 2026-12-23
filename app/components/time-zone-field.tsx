import { useEffect, useId, useRef, useState } from "react";

import type { ControlProps } from "~/components/form-fields";
import {
  buildTimeZoneOptions,
  currentZoneName,
  resolveTimeZone,
  searchTimeZones,
  type TimeZoneOption,
} from "~/lib/time-zone-search";
import { isValidTimeZone, timeZoneNames } from "~/lib/zoned-time";

/**
 * The `timeZone` input for profile forms: type a city, a plain-English name such as "Eastern", a
 * zone, an abbreviation or an offset and pick from the matches. When the member has no zone saved,
 * it fills in the one their browser reports; the server can't know it, so that happens after
 * hydration. The form won't submit a name that isn't a time zone.
 */
export function TimeZoneField({
  id,
  defaultValue,
  className = "",
  "aria-invalid": invalid,
  "aria-describedby": describedBy,
}: Partial<ControlProps> & { defaultValue: string; className?: string }) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // Built on first use, in the browser: computing every zone's offset is wasted work on the server.
  const optionsRef = useRef<TimeZoneOption[] | null>(null);
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const options = () => (optionsRef.current ??= buildTimeZoneOptions(timeZoneNames()));
  const matches = open ? searchTimeZones(options(), value) : [];
  const showList = matches.length > 0;

  useEffect(() => {
    if (value) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) setValue(currentZoneName(zone));
    // Only on mount: an emptied field stays empty while the member types.
  }, []);

  // Keep the keyboard's choice in view as it moves through a long list.
  useEffect(() => {
    if (showList) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, showList, listId]);

  /**
   * Marks a name that isn't a zone invalid, so the form won't submit it. This runs only when the
   * member leaves the field or submits: once a browser shows a validation message, it re-shows it
   * on every keystroke while the field stays invalid, and a half-typed name always is.
   */
  function checkValidity(text: string) {
    inputRef.current?.setCustomValidity(
      !text || isValidTimeZone(text) ? "" : "Choose a time zone from the list.",
    );
  }

  function choose(option: TimeZoneOption) {
    inputRef.current?.setCustomValidity("");
    setValue(option.zone);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
        return;
      }
      if (!showList) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + matches.length) % matches.length);
    } else if (event.key === "Enter" && showList) {
      event.preventDefault();
      choose(matches[active] ?? matches[0]!);
    } else if (event.key === "Enter") {
      // Enter submits the form without leaving the field.
      checkValidity(value);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        name="timeZone"
        required
        aria-invalid={invalid}
        aria-describedby={describedBy}
        value={value}
        onChange={(event) => {
          // Valid while typing, so a validation message already showing goes away.
          event.target.setCustomValidity("");
          setValue(event.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={(event) => event.target.select()}
        onBlur={() => {
          setOpen(false);
          const resolved = resolveTimeZone(options(), value);
          if (resolved && resolved !== value) setValue(resolved);
          checkValidity(resolved ?? value);
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder="Search by city, zone or UTC offset"
        className={className}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-auto border border-border-subtle bg-surface"
        >
          {matches.map((option, i) => (
            <li
              key={option.zone}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown, not click, so the input keeps focus and doesn't blur first.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(option);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-sm font-normal ${
                i === active ? "bg-surface-alt" : ""
              }`}
            >
              <span>
                <span className="text-ink">{option.city}</span>
                {option.name && <span className="ml-2 text-xs text-ink-muted">{option.name}</span>}
              </span>
              <span className="shrink-0 text-xs text-ink-muted">{option.offset}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
