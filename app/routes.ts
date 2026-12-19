import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  // The live build, for open tabs checking whether a deploy replaced theirs.
  route("version", "routes/version.ts"),
  route("media/:key", "routes/media.ts"),
  route("upload/photo", "routes/upload-photo.ts"),
  route("webhooks/postmark/suppressions", "routes/webhooks/postmark-suppressions.ts"),
  route("auth/callback", "routes/auth/auth-callback.tsx"),
  route("claim", "routes/auth/claim.tsx"),
  route("sign-out", "routes/auth/sign-out.tsx"),
  route("calendar.ics", "routes/calendar-ics.ts", { id: "calendar-feed-all" }),
  route("calendar/my/:file", "routes/calendar-ics.ts", { id: "calendar-feed-mine" }),

  // Authenticated members' app shell.
  layout("routes/members/layout.tsx", [
    route("welcome", "routes/members/welcome.tsx", { id: "welcome-index" }),
    route("welcome/:step", "routes/members/welcome.tsx", { id: "welcome-step" }),
    route("dashboard", "routes/members/dashboard.tsx"),
    // Reached from the dashboard, not the navigation.
    route("network-updates", "routes/members/network-updates.tsx"),
    route("directory", "routes/members/directory.tsx"),
    route("network", "routes/members/network.tsx"),
    route("desires", "routes/members/desires.tsx"),
    route("calendar", "routes/members/calendar.tsx"),
    route("events/new", "routes/members/event-edit.tsx", { id: "event-new" }),
    route("events/:eventId", "routes/members/event-detail.tsx"),
    route("events/:eventId/edit", "routes/members/event-edit.tsx", { id: "event-edit" }),
    route("events/:eventId/calendar.ics", "routes/members/event-ics.ts"),
    route("members/:profileId", "routes/members/profile-view.tsx"),
    route("invites", "routes/members/invites.tsx"),
    route("settings/profile", "routes/members/settings-profile.tsx"),
    route("settings/account", "routes/members/settings-account.tsx"),
    route("my-activity-history", "routes/members/activity-history.tsx"),
    // Admin pages 404 for everyone else (`requireAdmin`).
    route("admin/dashboard", "routes/admin/dashboard.tsx"),
    route("admin/applications", "routes/admin/applications.tsx"),
    route("admin/admins", "routes/admin/admins.tsx"),
    route("admin/sign-ins", "routes/admin/sign-ins.tsx"),
  ]),

  // The public website, with its header and footer.
  layout("routes/public/layout.tsx", [
    index("routes/public/home.tsx"),
    route("about", "routes/public/about.tsx"),
    route("board-members", "routes/public/board-members.tsx"),
    route("board-members/:slug", "routes/public/board-member.tsx"),
    route("apply-to-join", "routes/public/apply-to-join.tsx"),
    route("contact", "routes/public/contact.tsx"),
    route("sign-up", "routes/public/sign-up.tsx"),
    route("sign-in", "routes/public/sign-in.tsx"),
    route("unrecognized-email", "routes/auth/unrecognized-email.tsx"),
    route("join", "routes/public/join.tsx"),
    route("pending", "routes/auth/pending.tsx"),
    route("deactivated", "routes/auth/deactivated.tsx"),
    // Any other address: a 404 inside the site's header and footer.
    route("*", "routes/public/not-found.tsx"),
  ]),
] satisfies RouteConfig;
