import { data, redirect, useNavigation } from "react-router";

import { EventForm } from "~/components/event-form";
import { servicesContext } from "~/context";
import { parseDesireIdList } from "~/lib/desire-wall";
import { loadPromotableDesires, promoteDesiresToEvent } from "~/lib/desire-wall.server";
import {
  canEditEvent,
  eventChangeEmail,
  eventToFormFields,
  formatEventWhen,
  parseEventForm,
  scheduleChanged,
  type EventFormFields,
} from "~/lib/events";
import { eventInvitation } from "~/lib/event-emails";
import { createEvent, getEventRecord, rsvpMemberIds, updateEvent } from "~/lib/events.server";
import { emailMembers } from "~/lib/notify.server";
import { getViewerZone } from "~/lib/viewer-zone.server";
import { instantToZoned, timeZoneNames } from "~/lib/zoned-time";
import { addDays } from "~/lib/calendar";
import { isUuid } from "~/lib/uuid";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/event-edit";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `Lume Network – ${loaderData?.editing ? "Edit event" : "Host an event"}` }];
}

/** Loads an event the viewer may edit, or throws 404 for a missing one and 403 for someone else's. */
async function editableEvent(context: Route.LoaderArgs["context"], eventId: string) {
  const services = context.get(servicesContext);
  if (!isUuid(eventId)) throw new Response("Not found", { status: 404 });
  const record = await getEventRecord(services.db(), eventId);
  if (!record) throw new Response("Not found", { status: 404 });
  const access = await services.access();
  if (!canEditEvent({ viewerId: services.viewer!.userId, isAdmin: access.isAdmin, hostId: record.hostId, cohostIds: record.cohostIds })) {
    throw new Response("Only the event's hosts or an Admin can edit it.", { status: 403 });
  }
  if (record.status === "cancelled") throw redirect(`/events/${record.id}`);
  return record;
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const sql = services.db();
  const timeZones = timeZoneNames();

  if (params.eventId) {
    const record = await editableEvent(context, params.eventId);
    const originDesires = await loadPromotableDesires(sql, record.originDesireIds);
    return { editing: true, eventId: record.id, fields: eventToFormFields(record), timeZones, originDesires };
  }

  const { zone } = await getViewerZone(sql, services.viewer!.userId, request.headers.get("Cookie"));
  const desireIds = parseDesireIdList(new URL(request.url).searchParams.get("desires"));
  const originDesires = await loadPromotableDesires(sql, desireIds);
  const fields: EventFormFields = {
    title: originDesires.length === 1 ? `Salon: ${originDesires[0]!.title}` : "",
    description: "",
    category: "salon",
    date: addDays(instantToZoned(new Date(), zone).date, 7),
    time: "19:00",
    timezone: zone,
    durationMinutes: "90",
    locationKind: "online",
    meetingUrl: "",
    venueText: "",
    isExternalCrosspost: false,
    externalUrl: "",
    originDesireIds: originDesires.map((d) => d.id).join(","),
  };
  return { editing: false, eventId: null, fields, timeZones, originDesires };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const sql = services.db();
  const parsed = parseEventForm(await request.formData());
  if (!parsed.ok) return data({ errors: parsed.errors, fields: parsed.fields }, { status: 400 });
  const input = parsed.value;

  if (params.eventId) {
    const before = await editableEvent(context, params.eventId);
    await updateEvent(sql, before.id, input);
    if (scheduleChanged(before, input)) {
      const origin = new URL(request.url).origin;
      const link = `${origin}/events/${before.id}`;
      // Reloaded so the invitation carries the new time and a SEQUENCE after the old one's.
      const after = (await getEventRecord(sql, before.id))!;
      const recipients = (await rsvpMemberIds(sql, before.id)).filter((id) => id !== viewerId);
      await emailMembers(sql, services.sendEmail, recipients, { stream: "outbound", tag: "event-rescheduled" }, (recipient) => ({
        ...eventChangeEmail("rescheduled", { ...input, title: input.title }, link),
        attachments: [eventInvitation(after, recipient, "REQUEST", origin)],
      }));
    }
    throw redirect(`/events/${before.id}`);
  }

  // Only desires still open or scheduled can seed an event.
  const promotable = await loadPromotableDesires(sql, input.originDesireIds);
  const eventId = await createEvent(sql, viewerId, { ...input, originDesireIds: promotable.map((d) => d.id) });
  const promoted = await promoteDesiresToEvent(sql, promotable.map((d) => d.id), eventId);
  if (promoted.memberIds.length) {
    const link = new URL(`/events/${eventId}`, request.url).toString();
    const when = formatEventWhen(input, input.timezone);
    await emailMembers(
      sql,
      services.sendEmail,
      promoted.memberIds.filter((id) => id !== viewerId),
      { stream: "notifications-stream", choice: "desire_promoted", tag: "desire-promoted" },
      () => ({
        subject: `A desire you shared is happening: ${input.title}`,
        textBody: `A Lume member is hosting "${input.title}" (${when}), growing out of a desire you posted or +1'd: ${promoted.titles.map((t) => `"${t}"`).join(", ")}.\n\nRSVP here:\n${link}\n\nYou can turn these emails off in My settings.\n`,
      }),
    );
  }
  throw redirect(`/events/${eventId}`);
}

export default function EventEditPage({ loaderData, actionData }: Route.ComponentProps) {
  const navigation = useNavigation();
  const fields = actionData?.fields ?? loaderData.fields;
  const errors = actionData?.errors ?? {};
  return (
    <div className="space-y-5">
      <h1 className="text-heading-1">{loaderData.editing ? "Edit event" : "Host an event"}</h1>
      {!loaderData.editing && (
        <p className="max-w-2xl text-ink">
          Any member can host a Salon, workshop or gathering. Members see it in their own time zone, and the meeting
          link stays private to you and the people who RSVP.
        </p>
      )}
      <EventForm
        key={loaderData.eventId ?? "new"}
        fields={fields}
        errors={errors}
        timeZones={loaderData.timeZones}
        originDesires={loaderData.originDesires}
        submitLabel={loaderData.editing ? "Save changes" : "Create event"}
        cancelTo={loaderData.eventId ? `/events/${loaderData.eventId}` : "/calendar"}
        busy={navigation.state !== "idle"}
      />
    </div>
  );
}
