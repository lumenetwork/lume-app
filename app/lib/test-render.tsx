import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";

/**
 * Renders a component inside a router to the HTML a server would send, for tests of what it shows.
 * Clicks and typing need a browser: those are the e2e suite's.
 */
export function renderHtml(element: React.ReactNode, url = "/"): string {
  const Stub = createRoutesStub([{ path: "*", Component: () => element }]);
  // React separates neighbouring pieces of text with comments.
  return renderToString(<Stub initialEntries={[url]} />).replaceAll("<!-- -->", "");
}
