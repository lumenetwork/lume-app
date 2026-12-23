import type { ShouldRevalidateFunctionArgs } from "react-router";

/**
 * A `shouldRevalidate` for a route whose loader doesn't read the query string: a link that changes
 * only that, such as to open a panel or a tab, doesn't load its data again. A form post still does.
 */
export function unlessOnlyQueryChanged({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs): boolean {
  const onlyQueryChanged = currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search;
  if (!formMethod && onlyQueryChanged) return false;
  return defaultShouldRevalidate;
}
