import { createRequestHandler } from "react-router";

import { robotsTagFor } from "../app/lib/search-indexing";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request) {
    const response = await requestHandler(request);
    const robotsTag = robotsTagFor(new URL(request.url));
    if (robotsTag) response.headers.set("X-Robots-Tag", robotsTag);
    return response;
  },
} satisfies ExportedHandler<Env>;
