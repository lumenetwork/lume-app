import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  route("media/:key", "routes/media.ts"),
  route("webhooks/postmark/suppressions", "routes/webhooks/postmark-suppressions.ts"),

  // The public website, with its header and footer.
  layout("routes/public/layout.tsx", [
    index("routes/public/home.tsx"),
    route("about", "routes/public/about.tsx"),
    route("board-members", "routes/public/board-members.tsx"),
    route("board-members/:slug", "routes/public/board-member.tsx"),
    route("apply-to-join", "routes/public/apply-to-join.tsx"),
    route("contact", "routes/public/contact.tsx"),
    route("sign-up", "routes/public/sign-up.tsx"),
    // Any other address: a 404 inside the site's header and footer.
    route("*", "routes/public/not-found.tsx"),
  ]),
] satisfies RouteConfig;
