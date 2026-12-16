import { servicesContext } from "~/context";
import { parseFeedToken } from "~/lib/events";
import { findFeedOwner, listFeedEvents } from "~/lib/events.server";
import { buildIcsCalendar } from "~/lib/ics";
import type { Route } from "./+types/calendar-ics";

const LOCATION_LABEL: Record<string, string> = { online: "Online", in_person: "In person", hybrid: "Hybrid" };

/**
 * Live ICS feeds (CAL-6) that calendar apps poll without a session: `/calendar.ics?token=…` for
 * every Lume event, `/calendar/my/<token>.ics` for the member's own schedule. The token is the only
 * credential; an unknown, rotated or deactivated member's token gets a plain 404. Feeds never
 * include meeting links.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const mine = Boolean(params.file);
  const token = parseFeedToken(mine ? params.file : url.searchParams.get("token"));
  if (!token) return new Response("Not found", { status: 404 });

  const services = context.get(servicesContext);
  const sql = services.db();
  const profileId = await findFeedOwner(sql, token);
  if (!profileId) return new Response("Not found", { status: 404 });

  const events = await listFeedEvents(sql, { profileId, mine });
  const body = buildIcsCalendar(
    events.map((e) => ({
      uid: e.id,
      title: e.title,
      description: `${e.description}${e.description ? "\n\n" : ""}Details, RSVP and meeting link: ${url.origin}/events/${e.id}`,
      startsAt: e.startsAt,
      durationMinutes: e.durationMinutes,
      location: [LOCATION_LABEL[e.locationKind] ?? "", e.venueText ?? ""].filter(Boolean).join(" · "),
      url: `${url.origin}/events/${e.id}`,
      status: e.status,
      updatedAt: e.updatedAt,
    })),
    { name: mine ? "Lume – My Schedule" : "Lume Network" },
  );

  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${mine ? "lume-my-schedule" : "lume-calendar"}.ics"`,
      "Cache-Control": "private, max-age=300",
      "Referrer-Policy": "no-referrer",
    },
  });
}
