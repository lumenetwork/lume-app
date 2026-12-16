/** The text under a page's banner, in the site's reading width. */
export function PageBody({ children }: { children: React.ReactNode }) {
  return <div className="rich-text mx-auto mt-16 max-w-[62rem] px-6 md:px-12">{children}</div>;
}
