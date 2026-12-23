import { mediaUrl } from "~/lib/media";

/**
 * A member's photo in a circle or, without one, their initials. `className` sets its size and the
 * initials' type. `alt` describes the photo; without it, screen readers skip the photo or initials.
 */
export function Avatar({
  photoKey,
  initials,
  alt = "",
  className,
}: {
  photoKey: string | null;
  initials: string;
  alt?: string;
  className: string;
}) {
  if (photoKey) {
    return (
      <img
        src={mediaUrl(photoKey)}
        alt={alt}
        className={`shrink-0 rounded-full border border-border-subtle object-cover ${className}`}
      />
    );
  }
  return (
    <span aria-hidden={!alt || undefined} className={`grid shrink-0 place-items-center rounded-full bg-accent/15 ${className}`}>
      {initials}
    </span>
  );
}
