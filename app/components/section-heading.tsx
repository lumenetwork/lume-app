/**
 * A section's title over the brand's heavy 4px rule, which spans the content column. Open every
 * major section with one, and keep its title short and in sentence case.
 */
export function SectionHeading({
  title,
  description,
  id,
  className = "",
}: {
  title: string;
  description?: React.ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <div className={`mb-8 ${className}`}>
      <h2 id={id} className="border-b-4 border-border-strong pb-3 text-heading-2">
        {title}
      </h2>
      {description && <p className="mt-3 max-w-[42rem] text-ink-muted">{description}</p>}
    </div>
  );
}
