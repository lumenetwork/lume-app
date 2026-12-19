import { createRequestHandler } from "react-router";

import { redirectFor } from "../app/lib/redirects";
import { robotsTagFor } from "../app/lib/search-indexing";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const redirect = redirectFor(url);
    if (redirect) {
      return new Response(null, { status: redirect.status, headers: { Location: redirect.location } });
    }
    const response = await requestHandler(request);
    const robotsTag = robotsTagFor(url);
    if (robotsTag) response.headers.set("X-Robots-Tag", robotsTag);
    return response;
  },
} satisfies ExportedHandler<Env>;
