import { useState } from "react";
import { Form, Link } from "react-router";

import { EVENT_CATEGORIES, LOCATION_KINDS, type EventFormFields } from "~/lib/events";

const label = "block text-sm font-medium text-ink";
const input = "mt-1 w-full rounded border border-[#ccc] px-3 py-2";

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1 text-sm text-red-700">{message}</p> : null;
}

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
    <Form method="post" className="space-y-5 rounded-md border border-[#e3e3e3] bg-white p-6" noValidate>
      <input type="hidden" name="originDesireIds" value={originDesires.map((d) => d.id).join(",")} />
      {originDesires.length > 0 && (
        <div className="rounded border border-brand/20 bg-brand/5 p-3 text-sm">
          <p className="font-semibold text-brand-dark">Growing out of these desires</p>
          <ul className="mt-1 list-disc pl-5">
            {originDesires.map((d) => (
              <li key={d.id}>{d.title}</li>
            ))}
          </ul>
          <p className="mt-1 text-muted">Everyone who +1'd them will hear about this event.</p>
        </div>
      )}

      <label className={label}>
        Title
        <input name="title" required maxLength={160} defaultValue={fields.title} className={input} />
        <FieldError message={errors.title} />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Category
          <select name="category" defaultValue={fields.category || "salon"} className={input}>
            {EVENT_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <FieldError message={errors.category} />
        </label>
        <label className={label}>
          Length (minutes)
          <input name="durationMinutes" type="number" min={5} max={1440} step={5} required defaultValue={fields.durationMinutes || "60"} className={input} />
          <FieldError message={errors.durationMinutes} />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <label className={label}>
          Date
          <input name="date" type="date" required defaultValue={fields.date} className={input} />
          <FieldError message={errors.date} />
        </label>
        <label className={label}>
          Start time
          <input name="time" type="time" required defaultValue={fields.time} className={input} />
          <FieldError message={errors.time} />
        </label>
        <label className={label}>
          Time zone
          <select name="timezone" defaultValue={fields.timezone} className={input}>
            {timeZones.map((zone) => (
              <option key={zone} value={zone}>{zone.replace(/_/g, " ")}</option>
            ))}
          </select>
          <FieldError message={errors.timezone} />
        </label>
      </div>

      <fieldset>
        <legend className={label}>Where</legend>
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
        <FieldError message={errors.locationKind} />
      </fieldset>

      {locationKind !== "in_person" && (
        <label className={label}>
          Meeting link <span className="font-normal text-muted">(shown only to hosts and members who RSVP)</span>
          <input name="meetingUrl" type="url" defaultValue={fields.meetingUrl} placeholder="https://" className={input} />
          <FieldError message={errors.meetingUrl} />
        </label>
      )}
      {locationKind !== "online" && (
        <label className={label}>
          Venue
          <input name="venueText" maxLength={500} defaultValue={fields.venueText} className={input} />
          <FieldError message={errors.venueText} />
        </label>
      )}

      <label className={label}>
        Description
        <textarea name="description" rows={6} maxLength={8000} defaultValue={fields.description} className={input} />
        <FieldError message={errors.description} />
      </label>

      <div className="space-y-3 rounded border border-[#e3e3e3] p-4">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="isExternalCrosspost" checked={crosspost} onChange={(e) => setCrosspost(e.target.checked)} className="mt-1" />
          <span>
            <span className="font-medium text-ink">Cross-posted / external event</span>
            <span className="block text-muted">Hosted by another organization and shared here for Lume members. It gets its own badge and calendar filter.</span>
          </span>
        </label>
        {crosspost && (
          <label className={label}>
            Event's own page <span className="font-normal text-muted">(optional)</span>
            <input name="externalUrl" type="url" defaultValue={fields.externalUrl} placeholder="https://" className={input} />
            <FieldError message={errors.externalUrl} />
          </label>
        )}
      </div>

      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="cursor-pointer rounded bg-brand px-5 py-2 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
          {submitLabel}
        </button>
        <Link to={cancelTo} className="text-muted">Cancel</Link>
      </div>
    </Form>
  );
}
