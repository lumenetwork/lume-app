import { data, Form, Link, useNavigation } from "react-router";

import { AddToCalendar } from "~/components/add-to-calendar";
import { EventBadges } from "~/components/schedule-calendar";
import { servicesContext } from "~/context";
import { googleCalendarUrl, outlookCalendarUrl } from "~/lib/calendar-links";
import { isUuid } from "~/lib/desire-wall";
import { canEditEvent, categoryLabel, eventChangeEmail, formatEventWhen, isEventHost, LOCATION_KINDS } from "~/lib/events";
import { eventInvitation, rsvpConfirmationEmail } from "~/lib/event-emails";
import { cancelEvent, eventHostNames, getEventForViewer, getEventRecord, rsvpMemberIds } from "~/lib/events.server";
import { emailMembers } from "~/lib/notify.server";
import { setRsvp } from "~/lib/rsvps.server";
import { getViewerZone } from "~/lib/viewer-zone.server";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/event-detail";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `Lume Network – ${loaderData?.event.title ?? "Event"}` }];
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  if (!isUuid(params.eventId)) throw new Response("Not found", { status: 404 });
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const sql = services.db();
  const access = await services.access();
  const [view, viewerZone] = await Promise.all([
    getEventForViewer(sql, params.eventId, { id: viewerId, isAdmin: access.isAdmin }),
    getViewerZone(sql, viewerId, request.headers.get("Cookie")),
  ]);
  if (!view) throw new Response("Not found", { status: 404 });
  const ended = new Date(view.event.startsAt).getTime() + view.event.durationMinutes * 60_000 < Date.now();
  const forCalendarApps = { ...view.event, startsAt: new Date(view.event.startsAt), updatedAt: new Date(view.event.updatedAt) };
  const origin = new URL(request.url).origin;
  return {
    ...view,
    addToCalendar: {
      google: googleCalendarUrl(forCalendarApps, origin),
      outlook: outlookCalendarUrl(forCalendarApps, origin),
      ics: `/events/${view.event.id}/calendar.ics`,
    },
    zone: viewerZone.zone,
    ended,
    canEdit: canEditEvent(view.access),
    isHost: isEventHost(view.access),
    viewerRsvp: view.access.hasRsvp,
  };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  if (!isUuid(params.eventId)) throw new Response("Not found", { status: 404 });
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const sql = services.db();
  const form = await request.formData();
  const intent = form.get("intent");

  if (intent === "rsvp") {
    const result = await setRsvp(sql, params.eventId, viewerId, form.get("going") === "1");
    if (!result.ok) return data({ error: result.error }, { status: result.status });
    if (result.going && result.changed) await sendRsvpConfirmation(context, request, params.eventId);
    return { status: result.going ? "You're going." : "RSVP removed." };
  }

  if (intent === "cancel") {
    const access = await services.access();
    const record = await getEventRecord(sql, params.eventId);
    if (!record) throw new Response("Not found", { status: 404 });
    if (!canEditEvent({ viewerId, isAdmin: access.isAdmin, hostId: record.hostId, cohostIds: record.cohostIds })) {
      return data({ error: "Only the event's hosts or an Admin can cancel it." }, { status: 403 });
    }
    if (await cancelEvent(sql, record.id)) {
      const origin = new URL(request.url).origin;
      const link = `${origin}/events/${record.id}`;
      // Reloaded so the invitation's SEQUENCE comes after the cancellation.
      const cancelled = (await getEventRecord(sql, record.id)) ?? record;
      const recipients = (await rsvpMemberIds(sql, record.id)).filter((id) => id !== viewerId);
      await emailMembers(sql, services.sendEmail, recipients, { stream: "outbound", tag: "event-cancelled" }, (recipient) => ({
        ...eventChangeEmail("cancelled", record, link),
        attachments: [eventInvitation(cancelled, recipient, "CANCEL", origin)],
      }));
    }
    return { status: "Event cancelled. Members who RSVP'd have been emailed." };
  }

  return data({ error: "Unknown action." }, { status: 400 });
}

/**
 * Emails the member who just RSVP'd the event's details and a calendar invitation, unless they've
 * turned RSVP confirmations off. A failed send doesn't undo the RSVP.
 */
async function sendRsvpConfirmation(context: Route.ActionArgs["context"], request: Request, eventId: string) {
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const sql = services.db();
  const event = await getEventRecord(sql, eventId);
  if (!event) return;
  const [hostNames, { zone }] = await Promise.all([
    eventHostNames(sql, event),
    getViewerZone(sql, viewerId, request.headers.get("Cookie")),
  ]);
  const origin = new URL(request.url).origin;
  await emailMembers(
    sql,
    services.sendEmail,
    [viewerId],
    { stream: "notifications-stream", choice: "rsvp_confirmation", tag: "rsvp-confirmation" },
    (recipient) => rsvpConfirmationEmail({ event, hostNames, recipient, zone, origin }),
  );
}

export default function EventDetailPage({ loaderData, actionData }: Route.ComponentProps) {
  const { event, host, cohosts, attendees, originDesires, zone, ended, canEdit, isHost, viewerRsvp, addToCalendar } = loaderData;
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const startsAt = new Date(event.startsAt);
  const cancelled = event.status === "cancelled";
  const location = LOCATION_KINDS.find((l) => l.value === event.locationKind)?.label ?? event.locationKind;

  return (
    <div className="space-y-6">
      <Link to="/calendar" className="text-sm">← Calendar</Link>
      <section className="space-y-4 panel p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm text-ink-muted">{categoryLabel(event.category)}</p>
            <h1 className={`text-heading-1 ${cancelled ? "line-through" : ""}`}>{event.title}</h1>
            <div className="flex flex-wrap gap-1">
              <EventBadges event={{ status: event.status, isExternalCrosspost: event.isExternalCrosspost, viewerRsvp, viewerHosts: isHost }} />
            </div>
          </div>
          {canEdit && !cancelled && (
            <div className="flex gap-2">
              <Link to={`/events/${event.id}/edit`} className="border border-border-control px-3 py-1.5 text-sm text-ink no-underline hover:border-accent">Edit</Link>
              <Form method="post" onSubmit={(e) => { if (!confirm("Cancel this event? Everyone who RSVP'd will be emailed.")) e.preventDefault(); }}>
                <input type="hidden" name="intent" value="cancel" />
                <button type="submit" disabled={busy} className="btn btn-secondary btn-sm">Cancel event</button>
              </Form>
            </div>
          )}
        </div>

        <dl className="grid gap-3 text-sm sm:grid-cols-[140px_1fr]">
          <dt className="font-medium text-ink-muted">When</dt>
          <dd>
            {formatEventWhen({ startsAt, durationMinutes: event.durationMinutes }, zone)}
            {zone !== event.timezone && (
              <span className="block text-ink-muted">Host's time: {formatEventWhen({ startsAt, durationMinutes: event.durationMinutes }, event.timezone)}</span>
            )}
          </dd>
          <dt className="font-medium text-ink-muted">Where</dt>
          <dd>
            {location}
            {event.venueText && <span className="block">{event.venueText}</span>}
            {event.locationKind !== "in_person" && !cancelled && (
              event.meetingUrl ? (
                <a href={event.meetingUrl} target="_blank" rel="noreferrer noopener" className="block break-all font-semibold">
                  {event.meetingUrl}
                </a>
              ) : (
                <span className="block text-ink-muted">RSVP to see the meeting link.</span>
              )
            )}
          </dd>
          {event.externalUrl && (
            <>
              <dt className="font-medium text-ink-muted">Event page</dt>
              <dd><a href={event.externalUrl} target="_blank" rel="noreferrer noopener" className="break-all">{event.externalUrl}</a></dd>
            </>
          )}
          <dt className="font-medium text-ink-muted">Hosted by</dt>
          <dd>
            {[host, ...cohosts].filter(Boolean).map((p, i) => (
              <span key={p!.id}>{i > 0 && ", "}<Link to={`/members/${p!.id}`}>{p!.name}</Link></span>
            ))}
          </dd>
        </dl>

        {!cancelled && !ended && (
          <div className="flex flex-wrap items-center gap-3">
            <Form method="post" className="flex items-center gap-3">
              <input type="hidden" name="intent" value="rsvp" />
              <input type="hidden" name="going" value={viewerRsvp ? "0" : "1"} />
              <button
                type="submit"
                disabled={busy}
                aria-pressed={viewerRsvp}
                className={viewerRsvp ? "btn btn-secondary" : "btn"}
              >
                {viewerRsvp ? "Going · Cancel RSVP" : "RSVP"}
              </button>
            </Form>
            <AddToCalendar {...addToCalendar} />
            {actionData && "status" in actionData && <span className="text-sm text-ink-muted">{actionData.status}</span>}
          </div>
        )}
        {actionData && "error" in actionData && <p role="alert" className="field-error">{actionData.error}</p>}
        {ended && !cancelled && <p className="text-sm text-ink-muted">This event has ended.</p>}

        {event.description && <p className="whitespace-pre-wrap text-ink">{event.description}</p>}

        {originDesires.length > 0 && (
          <div className="border border-accent/20 bg-accent/5 p-3 text-sm">
            <p className="font-semibold text-ink">Grew out of these desires</p>
            <ul className="mt-1 list-disc pl-5">
              {originDesires.map((d) => (
                <li key={d.id}><Link to={`/desires?desire=${d.id}`}>{d.title}</Link></li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="panel p-6">
        <h2 className="text-heading-3">Going ({attendees.length})</h2>
        {attendees.length ? (
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {attendees.map((a) => (
              <li key={a.id}><Link to={`/members/${a.id}`}>{a.name}</Link></li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ink-muted">No RSVPs yet.</p>
        )}
      </section>
    </div>
  );
}
