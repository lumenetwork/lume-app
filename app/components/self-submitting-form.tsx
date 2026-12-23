import { useEffect, useRef } from "react";

/**
 * A page that posts `fields` as soon as it opens, for addresses in emails: scanners fetch links but
 * don't submit forms, so only a person's own visit counts. It's a plain form, not React Router's, so
 * the post is a full page load, which sets cookies. Without JavaScript it shows a button.
 */
export function SelfSubmittingForm({
  action,
  fields,
  children,
}: {
  action: string;
  fields: Record<string, string | null>;
  /** What the page says meanwhile. */
  children: React.ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.submit();
  }, []);

  return (
    <main className="container-narrow py-24 text-center">
      <p className="text-heading-3 font-medium text-brand-dark">{children}</p>
      <form ref={form} method="post" action={action} className="mt-6">
        {Object.entries(fields).map(([name, value]) => value && <input key={name} type="hidden" name={name} value={value} />)}
        <noscript>
          <button type="submit" className="btn">
            Continue
          </button>
        </noscript>
      </form>
    </main>
  );
}
