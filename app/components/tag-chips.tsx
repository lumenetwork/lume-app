/** The first few of a member's survey tags, small enough for a card. */
export function TagChips({ tags, max, className = "" }: { tags: string[]; max: number; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {tags.slice(0, max).map((tag) => (
        <span key={tag} className="rounded-full bg-surface-alt px-2.5 py-0.5 text-[11px] font-medium text-ink">
          {tag}
        </span>
      ))}
    </div>
  );
}
