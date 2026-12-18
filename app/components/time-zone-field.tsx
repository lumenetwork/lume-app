import { useEffect, useRef } from "react";

/**
 * The `timeZone` input for profile forms. When the member has no zone saved, it fills in the one
 * their browser reports; the server can't know it, so this happens after hydration.
 */
export function TimeZoneField({
  id,
  defaultValue,
  className,
}: {
  id?: string;
  defaultValue: string;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = ref.current;
    if (!input || input.value) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) input.value = zone;
  }, []);

  return (
    <input
      ref={ref}
      id={id}
      name="timeZone"
      required
      defaultValue={defaultValue}
      placeholder="e.g., America/Toronto"
      className={className}
    />
  );
}
