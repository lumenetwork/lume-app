import { useState } from "react";
import { Form, Link } from "react-router";

import { FIELD_LABEL } from "~/components/form-fields";
import { FieldError } from "~/components/messages";
import {
  EVENT_CATEGORIES,
  EVENT_DESCRIPTION_MAX,
  EVENT_TITLE_MAX,
  EVENT_VENUE_MAX,
  type EventFormFields,
  LOCATION_KINDS,
} from "~/lib/events";

const input = "mt-1 w-full border border-border-control px-3 py-2";

/**
 * The form for creating or editing an event (CAL-2). The host enters a date and clock time in a
 * zone of their choosing; the server stores the instant, and each member sees it in their own zone.
 */
export function EventForm({
  fields,
  errors,
  timeZones,
  originDesires,
  submitLabel,
  cancelTo,
  busy,
}: {
  fields: EventFormFields;
  errors: Partial<Record<keyof EventFormFields, string>>;
  timeZones: string[];
  originDesires: { id: string; title: string }[];
  submitLabel: string;
  cancelTo: string;
  busy: boolean;
}) {
  const [locationKind, setLocationKind] = useState(fields.locationKind || "online");
  const [crosspost, setCrosspost] = useState(fields.isExternalCrosspost);

  return (
    <Form method="post" className="space-y-5 panel p-6" noValidate>
      <input type="hidden" name="originDesireIds" value={originDesires.map((d) => d.id).join(",")} />
      {originDesires.length > 0 && (
        <div className="border border-accent/20 bg-accent/5 p-3 text-sm">
          <p className="font-semibold text-ink">Growing out of these desires</p>
          <ul className="mt-1 list-disc pl-5">
            {originDesires.map((d) => (
              <li key={d.id}>{d.title}</li>
            ))}
          </ul>
          <p className="mt-1 text-ink-muted">Everyone who +1'd them will hear about this event.</p>
        </div>
      )}

      <label className={FIELD_LABEL}>
        Title
        <input name="title" required maxLength={EVENT_TITLE_MAX} defaultValue={fields.title} className={input} />
        <FieldError>{errors.title}</FieldError>
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className={FIELD_LABEL}>
          Category
          <select name="category" defaultValue={fields.category || "salon"} className={input}>
            {EVENT_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <FieldError>{errors.category}</FieldError>
        </label>
        <label className={FIELD_LABEL}>
          Length (minutes)
          <input name="durationMinutes" type="number" min={5} max={1440} step={5} required defaultValue={fields.durationMinutes || "60"} className={input} />
          <FieldError>{errors.durationMinutes}</FieldError>
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <label className={FIELD_LABEL}>
          Date
          <input name="date" type="date" required defaultValue={fields.date} className={input} />
          <FieldError>{errors.date}</FieldError>
        </label>
        <label className={FIELD_LABEL}>
          Start time
          <input name="time" type="time" required defaultValue={fields.time} className={input} />
          <FieldError>{errors.time}</FieldError>
        </label>
        <label className={FIELD_LABEL}>
          Time zone
          <select name="timezone" defaultValue={fields.timezone} className={input}>
            {timeZones.map((zone) => (
              <option key={zone} value={zone}>{zone.replace(/_/g, " ")}</option>
            ))}
          </select>
          <FieldError>{errors.timezone}</FieldError>
        </label>
      </div>

      <fieldset>
        <legend className={FIELD_LABEL}>Where</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          {LOCATION_KINDS.map((kind) => (
            <label key={kind.value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="locationKind"
                value={kind.value}
                checked={locationKind === kind.value}
                onChange={() => setLocationKind(kind.value)}
              />
              {kind.label}
            </label>
          ))}
        </div>
        <FieldError>{errors.locationKind}</FieldError>
      </fieldset>

      {locationKind !== "in_person" && (
        <label className={FIELD_LABEL}>
          Meeting link <span className="font-normal text-ink-muted">(shown only to hosts and members who RSVP)</span>
          <input name="meetingUrl" type="url" defaultValue={fields.meetingUrl} placeholder="https://" className={input} />
          <FieldError>{errors.meetingUrl}</FieldError>
        </label>
      )}
      {locationKind !== "online" && (
        <label className={FIELD_LABEL}>
          Venue
          <input name="venueText" maxLength={EVENT_VENUE_MAX} defaultValue={fields.venueText} className={input} />
          <FieldError>{errors.venueText}</FieldError>
        </label>
      )}

      <label className={FIELD_LABEL}>
        Description
        <textarea name="description" rows={6} maxLength={EVENT_DESCRIPTION_MAX} defaultValue={fields.description} className={input} />
        <FieldError>{errors.description}</FieldError>
      </label>

      <div className="space-y-3 border border-border-subtle p-4">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="isExternalCrosspost" checked={crosspost} onChange={(e) => setCrosspost(e.target.checked)} className="mt-1" />
          <span>
            <span className="font-medium text-ink">Cross-posted / external event</span>
            <span className="block text-ink-muted">Hosted by another organization and shared here for Lume members.</span>
          </span>
        </label>
        {crosspost && (
          <label className={FIELD_LABEL}>
            Event's own page <span className="font-normal text-ink-muted">(optional)</span>
            <input name="externalUrl" type="url" defaultValue={fields.externalUrl} placeholder="https://" className={input} />
            <FieldError>{errors.externalUrl}</FieldError>
          </label>
        )}
      </div>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="btn">
          {submitLabel}
        </button>
        <Link to={cancelTo} className="text-ink-muted">Cancel</Link>
      </div>
    </Form>
  );
}
