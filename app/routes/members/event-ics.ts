import { servicesContext } from "~/context";
import { toIcsEvent } from "~/lib/calendar-links";
import { isUuid } from "~/lib/desire-wall";
import { getEventRecord } from "~/lib/events.server";
import { buildIcsCalendar } from "~/lib/ics";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/event-ics";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

/**
 * One event as an .ics file (CAL-5), for the event page's "Apple or other" link: a copy for the
 * member's own calendar app, with a link to the event's page and never the meeting link. It shares
 * the feeds' UID, so opening a fresh copy updates the old one in apps that match on it.
 */
export async function loader({ params, request, context }: Route.LoaderArgs) {
  if (!isUuid(params.eventId)) throw new Response("Not found", { status: 404 });
  const services = context.get(servicesContext);
  const event = await getEventRecord(services.db(), params.eventId);
  if (!event) throw new Response("Not found", { status: 404 });

  const body = buildIcsCalendar([toIcsEvent(event, new URL(request.url).origin)], { name: event.title });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="lume-event.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
