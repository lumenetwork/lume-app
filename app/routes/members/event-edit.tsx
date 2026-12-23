import { data, redirect, useNavigation } from "react-router";

import { EventForm } from "~/components/event-form";
import { parseDesireIdList } from "~/lib/desire-wall";
import { loadPromotableDesires, promoteDesiresToEvent } from "~/lib/desire-wall.server";
import { notifyDesirePromoted, notifyEventChange } from "~/lib/event-notifications.server";
import { canEditEvent, type EventFormFields, eventToFormFields, parseEventForm, scheduleChanged } from "~/lib/events";
import { createEvent, getEventRecord, updateEvent } from "~/lib/events.server";
import { notFound } from "~/lib/not-found";
import { getViewerZone } from "~/lib/viewer-zone.server";
import { instantToZoned, timeZoneNames } from "~/lib/zoned-time";
import { addDays } from "~/lib/calendar";
import { requireOnboardedMember, signedIn } from "~/middleware/guards.server";
import type { Route } from "./+types/event-edit";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `Lume Network – ${loaderData?.editing ? "Edit event" : "Host an event"}` }];
}

/** Loads an event the viewer may edit, or throws 404 for a missing one and 403 for someone else's. */
async function editableEvent(context: Route.LoaderArgs["context"], eventId: string) {
  const { services, sql, viewerId } = signedIn(context);
  const record = await getEventRecord(sql, eventId);
  if (!record) throw notFound();
  const access = await services.access();
  if (!canEditEvent({ viewerId, isAdmin: access.isAdmin, hostId: record.hostId, cohostIds: record.cohostIds })) {
    throw new Response(null, { status: 403, statusText: "Only the event's hosts or an Admin can edit it." });
  }
  if (record.status === "cancelled") throw redirect(`/events/${record.id}`);
  return record;
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const { sql, viewerId } = signedIn(context);
  // A select whose value isn't among its options picks the first, so a zone by some other name joins the list.
  const zonesWith = (zone: string) => [...new Set([...timeZoneNames(), zone])];

  if (params.eventId) {
    const record = await editableEvent(context, params.eventId);
    const originDesires = await loadPromotableDesires(sql, record.originDesireIds);
    const fields = eventToFormFields(record);
    return { editing: true, eventId: record.id, fields, timeZones: zonesWith(fields.timezone), originDesires };
  }

  const { zone } = await getViewerZone(sql, viewerId, request.headers.get("Cookie"));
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
  return { editing: false, eventId: null, fields, timeZones: zonesWith(fields.timezone), originDesires };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const { services, sql, viewerId } = signedIn(context);
  const parsed = parseEventForm(await request.formData());
  if (!parsed.ok) return data({ errors: parsed.errors, fields: parsed.fields }, { status: 400 });
  const input = parsed.value;

  if (params.eventId) {
    const before = await editableEvent(context, params.eventId);
    await updateEvent(sql, before.id, input);
    if (scheduleChanged(before, input)) {
      await notifyEventChange({ services, request, viewerId }, before.id, "rescheduled");
    }
    throw redirect(`/events/${before.id}`);
  }

  // Only desires still open or scheduled can seed an event.
  const promotable = await loadPromotableDesires(sql, input.originDesireIds);
  const originDesireIds = promotable.map((desire) => desire.id);
  const id = await createEvent(sql, viewerId, { ...input, originDesireIds });
  const promoted = await promoteDesiresToEvent(sql, originDesireIds, id);
  await notifyDesirePromoted({ services, request, viewerId }, { ...input, id }, promoted);
  throw redirect(`/events/${id}`);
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
