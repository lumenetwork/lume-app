/** Messages about how something went. Each shows nothing when there's nothing to say. */

type MessageProps = { children?: React.ReactNode; className?: string };

/** What's wrong with a field or a small form, beside it. A span, so it can sit inside the field's label. */
export function FieldError({ children, className = "" }: MessageProps) {
  if (!children) return null;
  return (
    <span role="alert" className={`field-error block ${className}`}>
      {children}
    </span>
  );
}

/** What went wrong with a page's action, in a box. */
export function FormError({ children, className = "" }: MessageProps) {
  if (!children) return null;
  return (
    <p role="alert" className={`form-error ${className}`}>
      {children}
    </p>
  );
}

/** That something worked, as the design system's `.notice` unless `className` says otherwise. */
export function StatusMessage({ children, className = "notice" }: MessageProps) {
  if (!children) return null;
  return (
    <p role="status" className={className}>
      {children}
    </p>
  );
}

/** What went wrong with a form on the public website, in its look. */
export function SiteFormError({ children, className = "" }: MessageProps) {
  if (!children) return null;
  return (
    <p role="alert" className={`rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 ${className}`}>
      {children}
    </p>
  );
}

/** What's wrong with a field on the public website, under it. */
export function SiteFieldError({ children, id }: { children?: React.ReactNode; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-sm text-red-700">
      {children}
    </p>
  );
}
