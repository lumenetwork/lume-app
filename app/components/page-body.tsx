/** The text under a page's banner, in the site's reading width. */
export function PageBody({ children }: { children: React.ReactNode }) {
  return (
    <div className="rich-text mx-auto mt-[55px] max-w-[1120px] px-6 md:px-12">{children}</div>
  );
}
